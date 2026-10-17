import { useState } from "react";
import { authApi } from "@/api/auth";
import { useAuthContext } from "@/context/AuthContext";
import { t } from "@/i18n";

/**
 * Profile section for accounts linked to Apple / Google: shows the providers and lets the user add an
 * email password so they are not locked to one provider. Renders nothing for password-only accounts.
 */
export function SignInMethods() {
  const { user, refreshUser } = useAuthContext();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const providers = user?.auth_providers ?? [];
  if (!user || providers.length === 0) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError(t("auth.passwordMin"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await authApi.setPassword(password);
      setPassword("");
      await refreshUser();
    } catch {
      setError(t("common.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-ds-bg-primary border border-ds-border mt-ds-3 p-ds-4 flex flex-col gap-ds-2">
      <p className="ds-body-strong text-ds-text-primary">{t("auth.signInMethods")}</p>
      {providers.map((p) => (
        <p key={p} className="ds-body-small text-ds-text-secondary">
          {p === "apple" ? t("auth.signedInWithApple") : t("auth.signedInWithGoogle")}
        </p>
      ))}
      {user.has_password ? (
        <p className="ds-caption text-ds-text-secondary">{t("auth.passwordSet", { email: user.email })}</p>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-ds-2">
          <p className="ds-caption text-ds-text-secondary">{t("auth.addPasswordHint", { email: user.email })}</p>
          <label htmlFor="set-password" className="block text-[13px] font-semibold leading-[18px] text-ds-text-secondary">
            {t("auth.addPassword")}
          </label>
          <input
            id="set-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-[48px] px-ds-3 bg-ds-bg-primary border border-ds-border rounded-ds-lg ds-body text-ds-text-primary outline-none focus:border-ds-interactive"
          />
          {error && <p className="ds-caption text-ds-feedback-saved">{error}</p>}
          <button
            type="submit"
            disabled={saving || password.length === 0}
            className="w-full h-[44px] rounded-ds-lg ds-body-strong bg-ds-interactive text-ds-text-inverse disabled:bg-ds-bg-secondary disabled:text-ds-text-disabled"
          >
            {saving ? "…" : t("auth.savePassword")}
          </button>
        </form>
      )}
    </div>
  );
}
