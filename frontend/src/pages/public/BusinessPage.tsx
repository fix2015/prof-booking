import { Link } from "react-router-dom";
import { AppHeader } from "@/components/mobile/AppHeader";
import { useAuthContext } from "@/context/AuthContext";
import { FindBusiness } from "@/features/business/FindBusiness";
import { SlotBoard } from "@/features/business/SlotBoard";
import { t } from "@/i18n";

/** Landing page for salon owners: what they get, claim an existing listing, or add a new business. */
export function BusinessPage() {
  const { isAuthenticated } = useAuthContext();
  const start = isAuthenticated ? "/dashboard" : "/login?tab=business";
  const benefits = [
    [t("business.b1_title"), t("business.b1_body")],
    [t("business.b2_title"), t("business.b2_body")],
    [t("business.b3_title"), t("business.b3_body")],
  ];
  const steps = [t("business.step1"), t("business.step2"), t("business.step3")];

  return (
    <div className="max-w-[768px] mx-auto min-h-screen bg-ds-bg-primary">
      <AppHeader variant="back-title" title={t("business.header")} />

      <section className="bg-ds-bg-inverse text-ds-text-inverse px-ds-4 sm:px-ds-8 py-ds-10 flex flex-col gap-ds-6">
        <div className="flex flex-col gap-ds-3 animate-rise-in">
          <h1 className="ds-display text-balance">{t("business.title")}</h1>
          <p className="ds-body-medium text-ds-text-disabled max-w-prose">{t("business.body")}</p>
        </div>
        <SlotBoard slots={12} />
        <Link to={start} className="h-ds-12 px-ds-6 rounded-ds-2xl bg-ds-bg-primary text-ds-text-primary ds-body-strong flex items-center justify-center sm:self-start transition-transform active:scale-[0.98]">
          {t("business.cta")}
        </Link>
      </section>

      <section className="px-ds-4 sm:px-ds-8 py-ds-8 flex flex-col gap-ds-3 border-b border-ds-border">
        <h2 className="ds-h2 text-ds-text-primary">{t("business.find_title")}</h2>
        <p className="ds-body text-ds-text-secondary">{t("business.find_body")}</p>
        <FindBusiness />
      </section>

      <section className="px-ds-4 sm:px-ds-8 py-ds-8 grid gap-ds-6 sm:grid-cols-3">
        {benefits.map(([title, body]) => (
          <div key={title} className="flex flex-col gap-ds-1">
            <h2 className="ds-h4 text-ds-text-primary">{title}</h2>
            <p className="ds-body text-ds-text-secondary">{body}</p>
          </div>
        ))}
      </section>

      <section className="px-ds-4 sm:px-ds-8 py-ds-8 bg-ds-bg-tertiary flex flex-col gap-ds-4">
        <h2 className="ds-h2 text-ds-text-primary">{t("business.steps_title")}</h2>
        <ol className="flex flex-col gap-ds-3">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-ds-3 ds-body-large text-ds-text-primary">
              <span aria-hidden className="h-ds-8 w-ds-8 shrink-0 rounded-ds-full bg-ds-interactive text-ds-text-inverse ds-label flex items-center justify-center">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <Link to={start} className="h-ds-12 px-ds-6 rounded-ds-2xl bg-ds-interactive text-ds-text-inverse ds-body-strong flex items-center justify-center sm:self-start">
          {t("business.cta")}
        </Link>
        {!isAuthenticated && <Link to="/login?tab=pro" className="ds-body-small text-ds-interactive underline">{t("business.pro_link")}</Link>}
      </section>
    </div>
  );
}
