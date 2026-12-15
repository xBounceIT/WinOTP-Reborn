import { ArrowLeft, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AccountSaveInput,
  AccountValidationHandler,
  OtpAccount,
  OtpAlgorithm,
  Route,
} from "@/lib/types";

interface ManualEntryPageProps {
  account?: OtpAccount;
  onNavigate: (route: Route) => void;
  onSave: (account: AccountSaveInput, onInvalid: AccountValidationHandler) => Promise<void>;
}

type FormError =
  | { field: "name" | "period"; message: string }
  | { field: "secret"; message: string; edited: boolean };

interface FormState {
  issuer: string;
  accountName: string;
  secret: string;
  algorithm: OtpAlgorithm;
  digits: "6" | "8";
  period: string;
}

function secretForSave(value: string) {
  return value.replace(/\s/g, "").toUpperCase();
}

function getFormState(account?: OtpAccount): FormState {
  return {
    issuer: account?.issuer ?? "",
    accountName: account?.accountName ?? "",
    secret: account?.secret ?? "",
    algorithm: account?.algorithm ?? "SHA1",
    digits: account?.digits === 8 ? "8" : "6",
    period: String(account?.period ?? 30),
  };
}

export function ManualEntryPage({ account, onNavigate, onSave }: ManualEntryPageProps) {
  const [form, setForm] = useState<FormState>(() => getFormState(account));
  const [error, setError] = useState<FormError>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (error?.field !== "secret" || !error.edited) return;

    // Only recheck edits to a rejected key. Ignore late replies after another edit or retry.
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const secret = secretForSave(form.secret);
      const valid = await window.winotp?.core.isValidOtpSecret(secret).catch(() => false);
      if (!cancelled && valid) setError(undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [error, form.secret]);

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    if (error?.field === "name" && (key === "issuer" || key === "accountName") && value.trim()) {
      setError(undefined);
    }
    if (error?.field === "period" && key === "period") {
      setError(undefined);
    }
    if (error?.field === "secret" && key === "secret" && !error.edited) {
      setError({ ...error, edited: true });
    }
  }

  async function submitForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) {
      return;
    }

    const secret = secretForSave(form.secret);

    if (!form.issuer.trim() && !form.accountName.trim()) {
      setError({ field: "name", message: "Enter an issuer or account name." });
      return;
    }

    setError(undefined);
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(
        {
          id: account?.id ?? crypto.randomUUID(),
          issuer: form.issuer.trim(),
          accountName: form.accountName.trim(),
          secret,
          algorithm: form.algorithm,
          digits: form.digits === "8" ? 8 : 6,
          period: form.period,
          createdAt: account?.createdAt ?? new Date().toISOString(),
          usageCount: account?.usageCount ?? 0,
          lastUsedAt: account?.lastUsedAt,
        },
        (field, message) =>
          setError(field === "secret" ? { field, message, edited: false } : { field, message }),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="page-scroll">
      <div className="page-shell">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="back-link"
          disabled={saving}
          onClick={() => onNavigate(account ? "home" : "add")}
        >
          <ArrowLeft size={14} />
          Back
        </Button>
        <h1 className="page-title">{account ? "Edit Account" : "Manual Entry"}</h1>

        <form className="form-stack" onSubmit={submitForm} noValidate>
          <div className="form-field">
            <Label className="form-field__label" htmlFor="issuer">
              Issuer
            </Label>
            <Input
              id="issuer"
              aria-invalid={error?.field === "name"}
              aria-describedby={error?.field === "name" ? "name-error" : undefined}
              placeholder="e.g., Google, GitHub, Microsoft"
              value={form.issuer}
              onChange={(event) => updateForm("issuer", event.target.value)}
            />
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="account-name">
              Account Name
            </Label>
            <Input
              id="account-name"
              aria-invalid={error?.field === "name"}
              aria-describedby={error?.field === "name" ? "name-error" : undefined}
              placeholder="e.g., user@example.com"
              value={form.accountName}
              onChange={(event) => updateForm("accountName", event.target.value)}
            />
            {error?.field === "name" && (
              <div id="name-error" className="inline-error" role="alert">
                {error.message}
              </div>
            )}
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="secret">
              Secret Key (Base32)
            </Label>
            <Input
              id="secret"
              readOnly={saving}
              aria-invalid={error?.field === "secret"}
              aria-describedby={error?.field === "secret" ? "secret-error" : undefined}
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="e.g., JBSWY3DPEHPK3PXP"
              value={form.secret}
              onChange={(event) => updateForm("secret", event.target.value.toUpperCase())}
            />
            <span className="form-field__hint">Spaces are ignored. Keep this key private.</span>
            {error?.field === "secret" && (
              <div id="secret-error" className="inline-error" role="alert">
                {error.message}
              </div>
            )}
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="algorithm">
              Algorithm
            </Label>
            <Select
              value={form.algorithm}
              onValueChange={(value) => updateForm("algorithm", value as OtpAlgorithm)}
            >
              <SelectTrigger id="algorithm" className="w-full">
                <SelectValue placeholder="Select algorithm" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SHA1">SHA1</SelectItem>
                <SelectItem value="SHA256">SHA256</SelectItem>
                <SelectItem value="SHA512">SHA512</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="digits">
              Digits
            </Label>
            <Select
              value={form.digits}
              onValueChange={(value) => updateForm("digits", value as "6" | "8")}
            >
              <SelectTrigger id="digits" className="w-full">
                <SelectValue placeholder="Select digits" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="6">6</SelectItem>
                <SelectItem value="8">8</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="period">
              Period (seconds)
            </Label>
            <Input
              id="period"
              aria-invalid={error?.field === "period"}
              aria-describedby={error?.field === "period" ? "period-error" : undefined}
              type="number"
              value={form.period}
              onChange={(event) => updateForm("period", event.target.value)}
            />
            {error?.field === "period" && (
              <div id="period-error" className="inline-error" role="alert">
                {error.message}
              </div>
            )}
          </div>

          <div className="form-actions">
            <Button type="submit" disabled={saving}>
              <Save size={15} />
              {saving ? "Saving…" : account ? "Save Changes" : "Add Account"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
