import { Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { providersApi } from "@/api/salons";
import { RouteFallback } from "@/components/shared/RouteFallback";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { COMPANY } from "@/config/company";
import { siteUrl } from "@/lib/site";

/** A card to print: `/print/claim/12` invites a business, `/print/book/mia-nails` stands on the salon's desk. */
export function PrintCardPage() {
  const { kind, id = "" } = useParams<{ kind: string; id: string }>();
  const invite = kind === "claim";
  const { data: provider, isLoading } = useQuery({
    queryKey: ["providers", "print", kind, id],
    queryFn: () => (invite ? providersApi.getPublic(Number(id)) : providersApi.getBySlug(id)),
    retry: false,
  });
  if (isLoading) return <RouteFallback fullScreen />;
  if (!provider) return <Navigate to="/" replace />;

  const url = siteUrl(invite ? `/claim/${provider.id}` : `/@${provider.slug}`);
  return (
    <div className="min-h-screen bg-ds-bg-tertiary print:bg-ds-bg-primary flex flex-col items-center gap-ds-6 p-ds-4 print:p-0">
      <article className="w-full max-w-[420px] bg-ds-bg-primary border border-ds-border rounded-ds-xl print:border-0 px-ds-8 py-ds-10 flex flex-col items-center text-center gap-ds-5">
        <h1 className="ds-display text-ds-text-primary text-balance">{invite ? t("card.claim_title", { name: provider.name }) : provider.name}</h1>
        <p className="ds-body-large text-ds-text-primary">{invite ? t("card.claim_body") : t("card.book_body")}</p>
        <QRCodeSVG value={url} size={220} level="M" title={url} />
        <p className="ds-body-strong text-ds-text-primary break-all">{url.replace(/^https?:\/\//, "")}</p>
        <p className="ds-caption text-ds-text-secondary">{invite ? t("card.claim_note", { email: COMPANY.email }) : "ProBook"}</p>
      </article>
      <Button className="print:hidden" onClick={() => window.print()}>{t("card.print")}</Button>
    </div>
  );
}
