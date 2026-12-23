import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { authApi } from "@/api/auth";
import { AppHeader } from "@/components/mobile/AppHeader";
import { useAuthContext } from "@/context/AuthContext";
import { BusinessForm, ClientForm, ProfessionalForm, SignInForm } from "@/features/auth/forms";
import { RoleChooser, type SignUpRole } from "@/features/auth/RoleChooser";
import { SocialLoginButtons } from "@/features/auth/SocialLoginButtons";
import { t } from "@/i18n";

const ROLES: SignUpRole[] = ["client", "business", "pro"];

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { isAuthenticated, role: accountRole } = useAuthContext();
  const { data: server } = useQuery({ queryKey: ["auth", "providers"], queryFn: authApi.providers, staleTime: Infinity, retry: false });

  const inviteToken = params.get("invite") ?? undefined;
  const claimId = Number(params.get("claim")) || undefined;
  // Return to where the user came from (e.g. "Sign in to report a review"); only same-app relative paths.
  const nextParam = params.get("next");
  const next = nextParam && /^\/(?![/\\])/.test(nextParam) ? nextParam : null;

  const requested = ROLES.find((r) => r === params.get("tab"));
  const [creating, setCreating] = useState(!!requested);
  const [role, setRole] = useState<SignUpRole>(requested ?? "client");

  if (isAuthenticated) return <Navigate to={next ?? (accountRole === "client" ? "/me" : "/dashboard")} replace />;

  const modes = [
    { create: false, label: t("login.tab_signin") },
    { create: true, label: t("login.tab_create") },
  ];
  const title = creating ? t("login.tab_create") : t("login.tab_signin");

  return (
    <div className="max-w-[768px] mx-auto min-h-screen flex flex-col bg-ds-bg-secondary">
      <AppHeader variant="back-title" title={title} onBack={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))} />

      <div className="w-full max-w-md mx-auto px-ds-4 py-ds-5 flex flex-col gap-ds-5">
        <div className="grid grid-cols-2 gap-ds-1 p-ds-1 rounded-ds-xl bg-ds-bg-tertiary">
          {modes.map(({ create, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={creating === create}
              onClick={() => setCreating(create)}
              className={`h-ds-10 rounded-ds-lg ds-body-strong transition-colors ${
                creating === create ? "bg-ds-bg-primary text-ds-text-primary shadow-sm" : "text-ds-text-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {creating && !inviteToken && !claimId && <RoleChooser value={role} onChange={setRole} />}

        <div key={creating ? role : "signin"} className="bg-ds-bg-primary border border-ds-border rounded-ds-2xl p-ds-4 flex flex-col gap-ds-4 animate-fade-in">
          {(!creating || role === "client") && <SocialLoginButtons />}
          {!creating && <SignInForm canReset={!!server?.password_reset} />}
          {creating && role === "client" && <ClientForm />}
          {creating && role === "business" && <BusinessForm claimId={claimId} />}
          {creating && role === "pro" && <ProfessionalForm inviteToken={inviteToken} />}
        </div>

        {creating ? (
          <p className="ds-caption text-center text-ds-text-secondary">
            {t("login.terms_agree")}{" "}
            <Link to="/terms" className="underline">{t("login.terms_of_service")}</Link>
            {" "}{t("common.and")}{" "}
            <Link to="/privacy" className="underline">{t("login.privacy_policy")}</Link>.
          </p>
        ) : (
          <Link to="/" className="ds-body-small text-center text-ds-interactive underline">{t("login.guest_link")}</Link>
        )}
      </div>
    </div>
  );
}
