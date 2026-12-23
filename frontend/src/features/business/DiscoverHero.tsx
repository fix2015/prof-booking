import { Link } from "react-router-dom";
import { t } from "@/i18n";
import { SlotBoard } from "./SlotBoard";

/** Top of Discover for visitors without an account: what this is, and the two ways in. */
export function DiscoverHero() {
  return (
    <section className="bg-ds-bg-inverse text-ds-text-inverse px-ds-4 py-ds-6 flex flex-col gap-ds-5">
      <div className="flex flex-col gap-ds-2 animate-rise-in">
        <h1 className="ds-display text-balance">{t("hero.title")}</h1>
        <p className="ds-body-large text-ds-text-disabled">{t("hero.body")}</p>
      </div>
      <SlotBoard />
      <div className="flex flex-wrap gap-ds-2">
        <Link to="/login?tab=client" className="flex-1 min-w-fit h-ds-12 px-ds-4 rounded-ds-2xl bg-ds-bg-primary text-ds-text-primary ds-body-strong flex items-center justify-center whitespace-nowrap transition-transform active:scale-[0.98]">
          {t("hero.cta_account")}
        </Link>
        <Link to="/business" className="flex-1 min-w-fit h-ds-12 px-ds-4 rounded-ds-2xl border border-ds-text-muted ds-body-strong flex items-center justify-center whitespace-nowrap transition-transform active:scale-[0.98]">
          {t("hero.cta_business")}
        </Link>
      </div>
    </section>
  );
}
