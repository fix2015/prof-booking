import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { providersApi } from "@/api/salons";
import { AppHeader } from "@/components/mobile/AppHeader";
import { CategoryChip } from "@/components/mobile/CategoryChip";
import { ProviderList } from "@/components/mobile/ProviderList";
import { Button } from "@/components/ui/button";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useTownProviders } from "@/hooks/useSalon";
import { t } from "@/i18n";
import { TOWNS } from "@/lib/towns";

/** Every nail, hair and beauty business in one town: bookable ones first, then the directory listings. */
export function TownPage({ slug }: Readonly<{ slug: string }>) {
  const navigate = useNavigate();
  const name = TOWNS[slug];
  const [type, setType] = useState("");
  const { data: town } = useQuery({ queryKey: ["providers", "town", slug], queryFn: () => providersApi.getTown(slug) });
  const list = useTownProviders(slug, type);
  const title = t("town.title", { town: name });
  usePageMeta(`${title} | ProBook`, t("town.meta", { town: name }));

  return (
    <div className="max-w-[768px] mx-auto min-h-screen bg-ds-bg-secondary flex flex-col">
      <AppHeader variant="back-title" title={name} onBack={() => navigate("/")} />

      <section className="bg-ds-bg-inverse text-ds-text-inverse px-ds-4 sm:px-ds-8 py-ds-10 flex flex-col gap-ds-3">
        <h1 className="ds-display text-balance animate-rise-in">{title}</h1>
        <p className="ds-body-large text-ds-text-disabled min-h-ds-6">{town && t("town.body", { count: town.total })}</p>
      </section>

      <div className="flex gap-ds-2 px-ds-4 py-ds-3 overflow-x-auto scrollbar-none bg-ds-bg-primary border-b border-ds-border">
        <CategoryChip label={t("town.all")} active={!type} onClick={() => setType("")} />
        {Object.entries(town?.types ?? {}).map(([label, count]) => (
          <CategoryChip key={label} label={`${label} ${count}`} active={type === label} onClick={() => setType(label)} />
        ))}
      </div>

      <div className="flex flex-col gap-ds-3 px-ds-4 py-ds-4">
        {list.isLoading && Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[100px] bg-ds-bg-primary rounded-ds-xl animate-pulse" aria-hidden />
        ))}
        {list.isError && <p role="alert" className="ds-body text-ds-text-secondary text-center py-ds-8">{t("common.error")}</p>}
        {list.data?.pages.map((page, i) => <ProviderList key={i} providers={page} />)}
        {list.hasNextPage && (
          <Button variant="outline" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t("town.more")}</Button>
        )}
      </div>

      <section className="mt-auto bg-ds-bg-primary border-t border-ds-border px-ds-4 sm:px-ds-8 py-ds-8 flex flex-col gap-ds-3">
        <h2 className="ds-h2 text-ds-text-primary">{t("town.owner_title", { town: name })}</h2>
        <p className="ds-body text-ds-text-secondary">{t("town.owner_body")}</p>
        <Link to="/business" className="h-ds-12 px-ds-6 rounded-ds-2xl bg-ds-interactive text-ds-text-inverse ds-body-strong flex items-center justify-center sm:self-start">
          {t("town.owner_cta")}
        </Link>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="ds-caption text-ds-text-secondary underline pt-ds-4">
          {t("town.osm")}
        </a>
      </section>
    </div>
  );
}
