use percent_encoding::percent_decode_str;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::num::NonZeroU32;
use url::Url;
use uuid::Uuid;

use crate::models::{
    canonicalize_legacy_base32, get_string, is_valid_base32, normalize_timestamp_value, OtpAccount,
    OtpAlgorithm,
};

pub const MAX_IMPORTED_ACCOUNT_COUNT: usize = 1_000;
const MAX_IMPORTED_ACCOUNT_COUNT_LABEL: &str = "1,000";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedAccountImport {
    pub accounts: Vec<OtpAccount>,
    pub skipped_count: usize,
}

// Compare the portable account identity, not URI spelling, UUIDs or usage metadata.
pub fn qr_account_identity(account: &OtpAccount) -> Result<String, String> {
    let secret = crate::otp::decode_base32(&account.secret)?;
    let identity = serde_json::to_vec(&(
        account.issuer.trim(),
        account.account_name.trim(),
        secret,
        account.algorithm,
        account.digits,
        account.period,
    ))
    .map_err(|_| "Unable to compare imported accounts.".to_string())?;
    Ok(hex::encode(Sha256::digest(identity)))
}

pub fn find_qr_import_duplicate<'a>(
    account: &OtpAccount,
    existing: &'a [OtpAccount],
) -> Result<Option<&'a OtpAccount>, String> {
    let identity = qr_account_identity(account)?;
    for candidate in existing {
        if qr_account_identity(candidate)? == identity {
            return Ok(Some(candidate));
        }
    }
    Ok(None)
}

fn decode_component(value: &str) -> Option<String> {
    percent_decode_str(value)
        .decode_utf8()
        .ok()
        .map(|value| value.into_owned())
}

fn parse_query(query: Option<&str>) -> Option<Vec<(String, String)>> {
    let mut values = Vec::new();
    for pair in query
        .unwrap_or_default()
        .split('&')
        .filter(|pair| !pair.is_empty())
    {
        let Some((key, value)) = pair.split_once('=') else {
            if decode_component(pair).is_some_and(|key| {
                ["period", "digits", "algorithm"]
                    .iter()
                    .any(|name| key.eq_ignore_ascii_case(name))
            }) {
                return None;
            }
            continue;
        };
        values.push((decode_component(key)?, decode_component(value)?));
    }
    Some(values)
}

fn query_value(query: &[(String, String)], name: &str) -> Option<String> {
    query
        .iter()
        .rev()
        .find(|(key, _)| key.eq_ignore_ascii_case(name))
        .map(|(_, value)| value.clone())
}

pub fn parse_otp_uri(uri: &str) -> Option<OtpAccount> {
    let parsed = Url::parse(uri.trim()).ok()?;
    if !parsed.scheme().eq_ignore_ascii_case("otpauth")
        || !parsed.host_str()?.eq_ignore_ascii_case("totp")
    {
        return None;
    }

    let query = parse_query(parsed.query())?;
    let secret = query_value(&query, "secret")?
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect::<String>()
        .to_ascii_uppercase();
    if !is_valid_base32(&secret) {
        return None;
    }

    let label = decode_component(parsed.path().trim_start_matches('/'))?;
    let (label_issuer, account_name) = match label.split_once(':') {
        Some((issuer, account_name)) => {
            (issuer.trim().to_string(), account_name.trim().to_string())
        }
        None => (String::new(), label.trim().to_string()),
    };
    let issuer = query_value(&query, "issuer")
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(label_issuer)
        .trim()
        .to_string();
    if issuer.is_empty() && account_name.is_empty() {
        return None;
    }

    let digits = match query_value(&query, "digits") {
        Some(value) => value
            .trim()
            .parse::<u8>()
            .ok()
            .filter(|d| matches!(d, 6 | 8))?,
        None => 6,
    };
    let period = match query_value(&query, "period") {
        Some(value) => value.trim().parse::<NonZeroU32>().ok()?.get(),
        None => 30,
    };
    let algorithm = match query_value(&query, "algorithm") {
        Some(value) => match value.trim().to_ascii_uppercase().as_str() {
            "0" | "SHA1" | "SHA-1" => OtpAlgorithm::Sha1,
            "1" | "SHA256" | "SHA-256" => OtpAlgorithm::Sha256,
            "2" | "SHA512" | "SHA-512" => OtpAlgorithm::Sha512,
            _ => return None,
        },
        None => OtpAlgorithm::Sha1,
    };

    Some(OtpAccount {
        id: Uuid::new_v4().simple().to_string(),
        issuer,
        account_name,
        secret,
        algorithm,
        digits,
        period,
        ..Default::default()
    })
}

pub fn parse_winauth_line(raw_line: Option<&str>) -> Result<OtpAccount, String> {
    let line = raw_line.unwrap_or_default().trim();
    if line.is_empty() {
        return Err("Line is empty.".to_string());
    }
    if !line.to_ascii_lowercase().starts_with("otpauth://") {
        return Err("Line is not an otpauth URI.".to_string());
    }

    let normalized = line.replace('+', "%20");
    let mut account =
        parse_otp_uri(&normalized).ok_or_else(|| "Line is invalid or unsupported.".to_string())?;
    let icon_query = Url::parse(&normalized)
        .ok()
        .and_then(|uri| parse_query(uri.query()));
    if account.issuer.trim().is_empty()
        && !account.account_name.trim().is_empty()
        && icon_query
            .as_deref()
            .and_then(|query| query_value(query, "icon"))
            .is_some_and(|icon| icon.eq_ignore_ascii_case("WinAuth"))
    {
        account.issuer = account.account_name.clone();
        account.account_name.clear();
    }
    Ok(account)
}

pub fn parse_legacy_json(content: &str) -> Result<ParsedAccountImport, String> {
    let value: Value = serde_json::from_str(content.trim_start_matches('\u{feff}'))
        .map_err(|_| "The file is not a valid WinOTP backup JSON file.".to_string())?;
    let entries = value
        .as_object()
        .ok_or_else(|| "The file is not a valid WinOTP backup JSON file.".to_string())?;

    let mut accounts = Vec::new();
    let mut skipped_count = 0;
    for (entry_id, source) in entries {
        if !source.is_object() {
            skipped_count += 1;
            continue;
        }

        match parse_legacy_account(entry_id, source) {
            Ok(account) => {
                if accounts.len() >= MAX_IMPORTED_ACCOUNT_COUNT {
                    return Err(format!(
                        "The import contains more than {MAX_IMPORTED_ACCOUNT_COUNT_LABEL} accounts."
                    ));
                }
                accounts.push(account);
            }
            Err(_) => skipped_count += 1,
        }
    }

    Ok(ParsedAccountImport {
        accounts,
        skipped_count,
    })
}

pub fn parse_winauth_text(content: Option<&str>) -> Result<ParsedAccountImport, String> {
    let mut accounts = Vec::new();
    let mut skipped_count = 0;
    for line in content
        .unwrap_or_default()
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
    {
        match parse_winauth_line(Some(line)) {
            Ok(account) => {
                if accounts.len() >= MAX_IMPORTED_ACCOUNT_COUNT {
                    return Err(format!(
                        "The import contains more than {MAX_IMPORTED_ACCOUNT_COUNT_LABEL} accounts."
                    ));
                }
                accounts.push(account);
            }
            Err(_) => skipped_count += 1,
        }
    }

    Ok(ParsedAccountImport {
        accounts,
        skipped_count,
    })
}

pub fn parse_legacy_account(entry_id: &str, source: &Value) -> Result<OtpAccount, String> {
    if source.is_null() {
        return Err(format!("Entry {entry_id} is null."));
    }

    let secret = get_string(source, "secret")
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect::<String>()
        .to_ascii_uppercase()
        .trim_end_matches('=')
        .to_string();
    if secret.is_empty() {
        return Err(format!("Entry {entry_id} has an empty secret."));
    }
    let secret = if is_valid_base32(&secret) {
        secret
    } else {
        canonicalize_legacy_base32(&secret)
            .ok_or_else(|| format!("Entry {entry_id} has an invalid Base32 secret."))?
    };

    let created = get_string(source, "created");
    let created_at = normalize_timestamp_value(&created)
        .unwrap_or_else(|| chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
    Ok(OtpAccount {
        id: Uuid::new_v4().simple().to_string(),
        issuer: get_string(source, "issuer").trim().to_string(),
        account_name: get_string(source, "name").trim().to_string(),
        secret,
        algorithm: OtpAlgorithm::Sha1,
        digits: 6,
        period: 30,
        created_at,
        usage_count: 0,
        last_used_at: None,
    })
}

pub fn import_summary(
    success_count: u64,
    fail_count: u64,
    skipped_count: u64,
    skipped_label: Option<&str>,
    replaced_count: u64,
    additional_message: Option<&str>,
) -> String {
    let mut message =
        format!("Import completed:\n• {success_count} account(s) imported successfully");
    if replaced_count > 0 {
        message.push_str(&format!(
            "\n• {replaced_count} existing account(s) replaced"
        ));
    }
    if fail_count > 0 {
        message.push_str(&format!("\n• {fail_count} account(s) failed to import"));
    }
    if skipped_count > 0 {
        let label = skipped_label
            .filter(|label| !label.is_empty())
            .map(|label| format!(" ({label})"))
            .unwrap_or_default();
        message.push_str(&format!("\n• {skipped_count} account(s) skipped{label}"));
    }
    if let Some(additional_message) = additional_message.filter(|message| !message.is_empty()) {
        message.push_str("\n\n");
        message.push_str(additional_message);
    }
    message
}

pub fn legacy_account_to_value(entry_id: &str, source: &Value) -> Result<Value, String> {
    Ok(serde_json::to_value(parse_legacy_account(entry_id, source)?).unwrap_or_else(|_| json!({})))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn qr_identity_matches_equivalent_uris_and_keeps_existing_account_metadata() {
        let first =
            parse_otp_uri("otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP&issuer=Example")
                .unwrap();
        let second =
            parse_otp_uri("OTPAUTH://totp/Example:alice?issuer=Example&secret=jbswy3dpehpk3pxp==")
                .unwrap();
        assert_ne!(first.id, second.id);
        assert_eq!(qr_account_identity(&first), qr_account_identity(&second));
        let existing = vec![first.clone()];
        assert_eq!(
            find_qr_import_duplicate(&second, &existing).unwrap(),
            Some(&first)
        );
        for variant in [
            OtpAccount {
                issuer: "Other".to_string(),
                ..second.clone()
            },
            OtpAccount {
                account_name: "bob".to_string(),
                ..second.clone()
            },
            OtpAccount {
                algorithm: OtpAlgorithm::Sha256,
                ..second.clone()
            },
            OtpAccount {
                digits: 8,
                ..second.clone()
            },
            OtpAccount {
                period: 60,
                ..second.clone()
            },
            OtpAccount {
                secret: "MFRGGZDFMZTWQ2LK".to_string(),
                ..second.clone()
            },
        ] {
            assert_eq!(find_qr_import_duplicate(&variant, &existing).unwrap(), None);
        }
    }

    #[test]
    fn parses_otp_uri_without_treating_plus_as_space() {
        let account = parse_otp_uri("otpauth://totp/My+Service?secret=JBSWY3DPEHPK3PXP").unwrap();
        assert_eq!(account.account_name, "My+Service");
    }

    #[test]
    fn winauth_preserves_supported_algorithms_and_skips_unsupported_parameters() {
        let uri = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";
        let text = format!(
            "{uri}&algorithm=SHA-256&digits=8\n\
             {uri}&algorithm=SHA1&digits=7\n\
             {uri}&algorithm=sha-512&digits=8\n\
             {uri}&algorithm=unknown\n\
             {uri}"
        );
        let result = parse_winauth_text(Some(&text)).unwrap();
        assert_eq!(result.skipped_count, 2);
        assert_eq!(
            result
                .accounts
                .iter()
                .map(|account| (account.algorithm, account.digits))
                .collect::<Vec<_>>(),
            [
                (OtpAlgorithm::Sha256, 8),
                (OtpAlgorithm::Sha512, 8),
                (OtpAlgorithm::Sha1, 6),
            ]
        );
    }

    #[test]
    fn otp_uri_recognizes_supported_algorithm_spellings() {
        let uri = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";
        for (names, expected) in [
            (["SHA1", "SHA-1", "0"], OtpAlgorithm::Sha1),
            (["SHA256", "sha%2D256", "1"], OtpAlgorithm::Sha256),
            (["SHA512", "SHA-512", "2"], OtpAlgorithm::Sha512),
        ] {
            for name in names {
                let account = parse_otp_uri(&format!("{uri}&Algorithm={name}&digits=6")).unwrap();
                assert_eq!(account.algorithm, expected, "{name}");
                assert_eq!(account.digits, 6);
            }
        }
    }

    #[test]
    fn otp_uri_rejects_explicit_unsupported_algorithm_or_digits() {
        let uri = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";
        for parameter in [
            "digits=7",
            "digits=0",
            "digits=abc",
            "digits=256",
            "digits=",
            "DIGITS",
            "algorithm=MD5",
            "algorithm=3",
            "algorithm=",
            "algor%69thm",
        ] {
            assert!(
                parse_otp_uri(&format!("{uri}&{parameter}")).is_none(),
                "{parameter}"
            );
        }
    }

    #[test]
    fn imports_default_and_valid_periods_but_skips_invalid_ones() {
        let uri = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";
        let text = format!("{uri}\n{uri}&period=45\n{uri}&period=0");
        let result = parse_winauth_text(Some(&text)).unwrap();
        assert_eq!(result.skipped_count, 1);
        assert_eq!(result.accounts.len(), 2);
        assert_eq!(result.accounts[0].period, 30);
        assert_eq!(result.accounts[1].period, 45);

        assert!(parse_otp_uri(&format!("{uri}&period")).is_none());
        for period in ["", "-1", "1.5", "abc", "4294967296"] {
            assert!(parse_otp_uri(&format!("{uri}&period={period}")).is_none());
        }
    }

    #[test]
    fn maps_winauth_issuer_only_lines() {
        let account = parse_winauth_line(Some(
            "otpauth://totp/Service?secret=JBSWY3DPEHPK3PXP&icon=WinAuth",
        ))
        .unwrap();
        assert_eq!(account.issuer, "Service");
        assert!(account.account_name.is_empty());
    }

    #[test]
    fn parses_legacy_json_and_normalizes_secret() {
        let result = parse_legacy_json(
            r#"{"valid":{"ISSUER":"ACME","Name":"jdoe","Secret":" JBS WY3DPEHPK3PXP "},"empty":{"secret":" "},"null":null}"#,
        )
        .unwrap();
        assert_eq!(result.accounts.len(), 1);
        assert_eq!(result.skipped_count, 2);
        assert_eq!(result.accounts[0].secret, "JBSWY3DPEHPK3PXP");
        assert_eq!(result.accounts[0].period, 30);
    }

    #[test]
    fn parses_legacy_json_with_unpadded_base32_secret() {
        let result = parse_legacy_json(r#"{"legacy":{"Secret":"ABCDEF"}}"#).unwrap();

        assert_eq!(result.accounts.len(), 1);
        assert_eq!(result.skipped_count, 0);
        assert_eq!(result.accounts[0].secret, "ABCDEF==");
    }

    #[test]
    fn parses_winauth_text_and_counts_invalid_lines() {
        let result = parse_winauth_text(Some(
            "WinAuth export\notpauth://totp/Valid?secret=JBSWY3DPEHPK3PXP\notpauth://totp/Invalid?digits=6",
        ))
        .unwrap();
        assert_eq!(result.accounts.len(), 1);
        assert_eq!(result.skipped_count, 2);
    }

    #[test]
    fn summary_has_stable_section_order() {
        assert_eq!(
            import_summary(1, 2, 3, Some("invalid"), 4, Some("Done.")),
            "Import completed:\n• 1 account(s) imported successfully\n• 4 existing account(s) replaced\n• 2 account(s) failed to import\n• 3 account(s) skipped (invalid)\n\nDone."
        );
    }
}
