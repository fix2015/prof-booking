import { Navigate, useParams } from "react-router-dom";
import { Check } from "lucide-react";
import { RouteFallback } from "@/components/shared/RouteFallback";
import { ClaimButton } from "@/features/business/ClaimButton";
import { SlotBoard } from "@/features/business/SlotBoard";
import { usePublicProvider } from "@/hooks/useSalon";
import { t } from "@/i18n";
import { COMPANY } from "@/config/company";

/** Where the QR code on an invitation card leads: this one business, ready to be taken over. */
export function ClaimPage() {
  const { providerId } = useParams<{ providerId: string }>();
  const { data: provider, isLoading } = usePublicProvider(Number(providerId));
  if (isLoading) return <RouteFallback fullScreen />;
  if (!provider || provider.is_demo) return <Navigate to="/business" replace />;
  if (provider.is_claimed !== false) return <Navigate to={`/providers/${provider.id}`} replace />;

  const removal = `mailto:${COMPANY.email}?subject=${encodeURIComponent(`Remove listing #${provider.id}: ${provider.name}`)}`;
  return (
    <div className="max-w-[768px] mx-auto min-h-screen bg-ds-bg-primary flex flex-col">
      <section className="bg-ds-bg-inverse text-ds-text-inverse px-ds-4 sm:px-ds-8 py-ds-10 flex flex-col gap-ds-6">
        <div className="flex flex-col gap-ds-3 animate-rise-in">
          <h1 className="ds-display text-balance">{t("claim.title", { name: provider.name })}</h1>
          {provider.address && <p className="ds-body text-ds-text-disabled">{provider.address}</p>}
          <p className="ds-body-large text-ds-text-disabled max-w-prose">{t("claim.body")}</p>
        </div>
        <SlotBoard />
        <ClaimButton
          providerId={provider.id}
          label={t("claim.cta")}
          className="h-ds-12 px-ds-6 rounded-ds-2xl bg-ds-bg-primary text-ds-text-primary ds-body-strong sm:self-start transition-transform active:scale-[0.98]"
        />
      </section>
      <section className="px-ds-4 sm:px-ds-8 py-ds-8 flex flex-col gap-ds-4">
        <ul className="flex flex-col gap-ds-3">
          {[
            [t("business.b1_title"), t("business.b1_body")],
            [t("business.b2_title"), t("business.b2_body")],
            [t("business.b3_title"), t("business.b3_body")],
          ].map(([title, body]) => (
            <li key={title} className="flex gap-ds-3 ds-body text-ds-text-secondary">
              <Check className="h-5 w-5 mt-ds-1 shrink-0 text-ds-feedback-success" aria-hidden />
              <span><strong className="block ds-body-strong text-ds-text-primary">{title}</strong>{body}</span>
            </li>
          ))}
        </ul>
        <p className="ds-body text-ds-text-secondary">{t("claim.check")}</p>
        <a href={removal} className="ds-body-small text-ds-text-secondary underline self-start">{t("claim.remove")}</a>
      </section>
    </div>
  );
}
