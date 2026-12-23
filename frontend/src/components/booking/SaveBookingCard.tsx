import { useState } from "react";
import { useAuthContext } from "@/context/AuthContext";
import { AuthField, FormError, SubmitButton } from "@/features/auth/AuthField";
import { authErrorKey, validateFields, type FieldErrors } from "@/features/auth/authErrors";
import { SocialLoginButtons } from "@/features/auth/SocialLoginButtons";
import { useRegisterClient } from "@/hooks/useAuth";
import { useGuestSession } from "@/hooks/useGuestSession";
import { t } from "@/i18n";

/** Shown to guests right after booking: one password turns the details they just typed into an account. */
export function SaveBookingCard() {
  const { isAuthenticated } = useAuthContext();
  const { guestProfile } = useGuestSession();
  const [startedAsGuest] = useState(!isAuthenticated);
  const [email, setEmail] = useState(guestProfile?.email ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const register = useRegisterClient();

  if (!startedAsGuest) return null;
  if (isAuthenticated) {
    return <p role="status" className="ds-body-strong text-ds-feedback-success bg-ds-feedback-success-bg rounded-ds-xl p-ds-3 animate-rise-in">{t("save.done")}</p>;
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateFields({ email, password }, ["email", "password"]);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    register.mutate({ name: guestProfile?.name, phone: guestProfile?.phone, email: email.trim(), password });
  }
  return (
    <form noValidate onSubmit={submit} className="bg-ds-bg-primary rounded-ds-xl border border-ds-border p-ds-4 flex flex-col gap-ds-3">
      <div>
        <h3 className="ds-h4 text-ds-text-primary">{t("save.title")}</h3>
        <p className="ds-body text-ds-text-secondary">{t("save.body")}</p>
      </div>
      <SocialLoginButtons />
      <FormError message={register.isError ? t(authErrorKey(register.error, "register")) : null} />
      <AuthField label={t("login.email")} type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} />
      <AuthField label={t("login.password")} type="password" autoComplete="new-password" value={password} onChange={setPassword} error={errors.password} hint={t("auth.password_rule")} />
      <SubmitButton pending={register.isPending} label={t("login.create_account_cta")} />
    </form>
  );
}
