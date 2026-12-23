import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { authApi } from "@/api/auth";
import { AppHeader } from "@/components/mobile/AppHeader";
import { AuthField, FormError, SubmitButton } from "@/features/auth/AuthField";
import { authErrorKey, validateFields } from "@/features/auth/authErrors";
import { t } from "@/i18n";

/** Opened from the link in the password reset email. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const reset = useMutation({ mutationFn: () => authApi.resetPassword(token, password) });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateFields({ password }, ["password"]).password;
    setError(found);
    if (!found) reset.mutate();
  }
  return (
    <div className="max-w-[768px] mx-auto min-h-screen bg-ds-bg-secondary">
      <AppHeader variant="back-title" title={t("auth.reset_title")} />
      <div className="w-full max-w-md mx-auto px-ds-4 py-ds-5">
        <div className="bg-ds-bg-primary border border-ds-border rounded-ds-2xl p-ds-4 flex flex-col gap-ds-4">
          {reset.isSuccess ? (
            <>
              <p role="status" className="ds-body text-ds-text-primary">{t("auth.reset_done")}</p>
              <Link to="/login" className="h-ds-12 rounded-ds-lg ds-body-strong bg-ds-interactive text-ds-text-inverse flex items-center justify-center">{t("login.tab_signin")}</Link>
            </>
          ) : (
            <form noValidate className="flex flex-col gap-ds-4" onSubmit={submit}>
              <FormError message={!token ? t("auth.err.reset") : reset.isError ? t(authErrorKey(reset.error, "reset")) : null} />
              <AuthField label={t("login.password")} type="password" autoComplete="new-password" value={password} onChange={setPassword} error={error} hint={t("auth.password_rule")} />
              <SubmitButton pending={reset.isPending} label={t("auth.reset_save")} />
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
