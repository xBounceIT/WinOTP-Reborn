import type { OtpAccount } from "./types";

export function getAccountLabel(account: Pick<OtpAccount, "issuer" | "accountName">) {
  const issuer = account.issuer.trim();
  const accountName = account.accountName.trim();
  if (issuer && accountName) {
    return `${issuer} (${accountName})`;
  }

  return issuer || accountName || "Account";
}
