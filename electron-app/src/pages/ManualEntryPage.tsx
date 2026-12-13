import { ArrowLeft, Save } from "lucide-react";
import { useRef, useState } from "react";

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
import type { AccountSaveInput, OtpAccount, OtpAlgorithm, Route } from "@/lib/types";

interface ManualEntryPageProps {
  account?: OtpAccount;
  onNavigate: (route: Route) => void;
  onSave: (account: AccountSaveInput, onError: (message: string) => void) => Promise<void>;
}

interface FormState {
  issuer: string;
  accountName: string;
  secret: string;
  algorithm: OtpAlgorithm;
  digits: "6" | "8";
  period: string;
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
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setError("");
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submitForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) {
      return;
    }

    const secret = form.secret.replace(/\s/g, "").toUpperCase();

    if (!form.issuer.trim() && !form.accountName.trim()) {
      setError("Enter an issuer or account name.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const input: AccountSaveInput = {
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
      };
      await onSave(input, setError);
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
              placeholder="e.g., user@example.com"
              value={form.accountName}
              onChange={(event) => updateForm("accountName", event.target.value)}
            />
          </div>

          <div className="form-field">
            <Label className="form-field__label" htmlFor="secret">
              Secret Key (Base32)
            </Label>
            <Input
              id="secret"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="e.g., JBSWY3DPEHPK3PXP"
              value={form.secret}
              onChange={(event) => updateForm("secret", event.target.value.toUpperCase())}
            />
            <span className="form-field__hint">Spaces are ignored. Keep this key private.</span>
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
              type="number"
              value={form.period}
              onChange={(event) => updateForm("period", event.target.value)}
            />
          </div>

          {error && (
            <div className="inline-error -my-2" role="alert">
              {error}
            </div>
          )}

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
