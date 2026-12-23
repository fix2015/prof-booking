import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { authApi } from "@/api/auth";
import { useLogin, useRegisterClient, useRegisterOwner, useRegisterProfessional } from "@/hooks/useAuth";
import { useGuestSession } from "@/hooks/useGuestSession";
import { usePublicProvider } from "@/hooks/useSalon";
import { t } from "@/i18n";
import { AuthField, FormError, SubmitButton } from "./AuthField";
import { authErrorKey, validateFields, type FieldErrors } from "./authErrors";
import { ProviderPicker } from "./ProviderPicker";

// Signing in re-renders LoginPage, which sends the user on: the forms have nothing to do on success.

const FORM = "flex flex-col gap-ds-4";

/** Form values + inline errors; an error disappears as soon as its field is edited. */
function useFields<T extends Record<string, string>>(initial: T) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const bind = (key: keyof T & string) => ({
    value: form[key],
    error: errors[key],
    onChange: (value: string) => {
      setForm((f) => ({ ...f, [key]: value }));
      setErrors((e) => ({ ...e, [key]: undefined }));
    },
  });
  const isValid = (required: (keyof T & string)[]) => {
    const found = validateFields(form, required);
    setErrors(found);
    // Take people to the first field that needs them
    requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
    return Object.keys(found).length === 0;
  };
  return { form, bind, isValid };
}

function ForgotPassword({ email, onBack }: Readonly<{ email: string; onBack: () => void }>) {
  const { form, bind, isValid } = useFields({ email });
  const send = useMutation({ mutationFn: () => authApi.forgotPassword(form.email.trim()) });
  return (
    <form noValidate className={FORM} onSubmit={(e) => { e.preventDefault(); if (isValid(["email"])) send.mutate(); }}>
      <h2 className="ds-h3 text-ds-text-primary">{t("auth.forgot_title")}</h2>
      {send.isSuccess ? (
        <p role="status" className="ds-body text-ds-text-primary">{t("auth.forgot_sent")}</p>
      ) : (
        <>
          <p className="ds-body text-ds-text-secondary">{t("auth.forgot_body")}</p>
          <FormError message={send.isError ? t(authErrorKey(send.error, "reset")) : null} />
          <AuthField label={t("login.email")} type="email" autoComplete="email" {...bind("email")} />
          <SubmitButton pending={send.isPending} label={t("auth.forgot_send")} />
        </>
      )}
      <button type="button" onClick={onBack} className="ds-body-small text-ds-interactive underline">{t("common.back")}</button>
    </form>
  );
}

export function SignInForm({ canReset }: Readonly<{ canReset: boolean }>) {
  const login = useLogin();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  if (forgot) return <ForgotPassword email={identifier.includes("@") ? identifier : ""} onBack={() => setForgot(false)} />;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = identifier.trim();
    if (!id || !password) return;
    login.mutate(id.includes("@") ? { email: id, password } : { phone: id, password });
  }
  return (
    <form className={FORM} onSubmit={submit}>
      <FormError message={login.isError ? t(authErrorKey(login.error, "signin")) : null} />
      <AuthField label={t("login.email_or_phone")} value={identifier} onChange={setIdentifier} autoComplete="username" autoCapitalize="none" required />
      <AuthField label={t("login.password")} type="password" value={password} onChange={setPassword} autoComplete="current-password" required />
      <SubmitButton pending={login.isPending} label={t("login.tab_signin")} />
      {canReset && (
        <button type="button" onClick={() => setForgot(true)} className="ds-body-small text-ds-interactive underline">{t("auth.forgot")}</button>
      )}
    </form>
  );
}

export function ClientForm() {
  const register = useRegisterClient();
  const { guestProfile } = useGuestSession();
  const { form, bind, isValid } = useFields({
    name: guestProfile?.name ?? "", email: guestProfile?.email ?? "", phone: guestProfile?.phone ?? "", password: "",
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid(["name", "email", "password"])) return;
    register.mutate({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined, password: form.password });
  }
  return (
    <form noValidate className={FORM} onSubmit={submit}>
      <FormError message={register.isError ? t(authErrorKey(register.error, "register")) : null} />
      <AuthField label={t("login.full_name")} autoComplete="name" {...bind("name")} />
      <AuthField label={t("login.email")} type="email" autoComplete="email" {...bind("email")} />
      <AuthField label={t("login.phone")} type="tel" autoComplete="tel" optional placeholder="07911 123456" {...bind("phone")} />
      <AuthField label={t("login.password")} type="password" autoComplete="new-password" hint={t("auth.password_rule")} {...bind("password")} />
      <SubmitButton pending={register.isPending} label={t("login.create_account_cta")} />
    </form>
  );
}

/** A new business, or (with `claimId`) an owner asking to take over a listing that is already here. */
export function BusinessForm({ claimId }: Readonly<{ claimId?: number }>) {
  const register = useRegisterOwner();
  const { data: listing } = usePublicProvider(claimId ?? 0);
  const [worksThere, setWorksThere] = useState(true);
  const { form, bind, isValid } = useFields({ business: "", address: "", name: "", email: "", phone: "", password: "" });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid([...(claimId ? [] : ["business" as const]), "name", "email", "phone", "password"])) return;
    register.mutate({
      name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password,
      ...(claimId
        ? { claim_provider_id: claimId }
        : { provider_name: form.business.trim(), provider_address: form.address.trim(), works_there: worksThere }),
    });
  }
  return (
    <form noValidate className={FORM} onSubmit={submit}>
      <FormError message={register.isError ? t(authErrorKey(register.error, claimId ? "claim" : "register")) : null} />
      {claimId ? (
        <p className="ds-body text-ds-text-primary bg-ds-bg-tertiary rounded-ds-lg p-ds-3">
          {t("auth.claiming", { name: listing?.name ?? `#${claimId}` })}
        </p>
      ) : (
        <>
          <AuthField label={t("register.business_name")} autoComplete="organization" {...bind("business")} />
          <AuthField label={t("register.business_address")} autoComplete="street-address" optional {...bind("address")} />
        </>
      )}
      <AuthField label={t("login.full_name")} autoComplete="name" {...bind("name")} />
      <AuthField label={t("login.email")} type="email" autoComplete="email" {...bind("email")} />
      <AuthField label={t("login.phone")} type="tel" autoComplete="tel" placeholder="07911 123456" {...bind("phone")} />
      <AuthField label={t("login.password")} type="password" autoComplete="new-password" hint={t("auth.password_rule")} {...bind("password")} />
      {!claimId && (
        <label className="flex items-start gap-ds-3 rounded-ds-lg border border-ds-border p-ds-3 cursor-pointer">
          <input type="checkbox" checked={worksThere} onChange={(e) => setWorksThere(e.target.checked)} className="mt-ds-1 h-4 w-4 accent-ds-interactive" />
          <span>
            <span className="block ds-body-strong text-ds-text-primary">{t("auth.works_there")}</span>
            <span className="block ds-caption text-ds-text-secondary">{t("auth.works_there_hint")}</span>
          </span>
        </label>
      )}
      <SubmitButton pending={register.isPending} label={t("login.create_account_cta")} />
    </form>
  );
}

export function ProfessionalForm({ inviteToken }: Readonly<{ inviteToken?: string }>) {
  const register = useRegisterProfessional();
  const [providerIds, setProviderIds] = useState<number[]>([]);
  const { form, bind, isValid } = useFields({ name: "", email: "", phone: "", password: "" });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid(["name", "email", "phone", "password"])) return;
    register.mutate({
      name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password,
      invite_token: inviteToken, provider_ids: inviteToken ? undefined : providerIds,
    });
  }
  return (
    <form noValidate className={FORM} onSubmit={submit}>
      <FormError message={register.isError ? t(authErrorKey(register.error, inviteToken ? "invite" : "register")) : null} />
      {inviteToken && (
        <p className="ds-body text-ds-text-primary bg-ds-bg-tertiary rounded-ds-lg p-ds-3">{t("register.pro.invite_notice")}</p>
      )}
      <AuthField label={t("login.full_name")} autoComplete="name" {...bind("name")} />
      <AuthField label={t("login.email")} type="email" autoComplete="email" {...bind("email")} />
      <AuthField label={t("login.phone")} type="tel" autoComplete="tel" placeholder="07911 123456" {...bind("phone")} />
      <AuthField label={t("login.password")} type="password" autoComplete="new-password" hint={t("auth.password_rule")} {...bind("password")} />
      {!inviteToken && <ProviderPicker value={providerIds} onChange={setProviderIds} />}
      <SubmitButton pending={register.isPending} label={t("login.create_account_cta")} />
    </form>
  );
}
