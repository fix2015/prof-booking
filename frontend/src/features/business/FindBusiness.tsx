import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { providersApi } from "@/api/salons";
import { SearchBar } from "@/components/mobile/SearchBar";
import { t } from "@/i18n";
import { ClaimButton } from "./ClaimButton";

/** Owners look up their business among the imported listings and claim it. */
export function FindBusiness() {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  const { data } = useQuery({
    queryKey: ["providers", "search", "claim", query],
    queryFn: () => providersApi.search({ q: query, limit: 6 }),
    enabled: query.length >= 2,
  });
  const matches = data?.filter((p) => !p.is_demo);

  return (
    <div className="flex flex-col gap-ds-3">
      <SearchBar value={input} onChange={setInput} placeholder={t("business.find_placeholder")} />
      {query.length >= 2 && matches && (
        <ul className="flex flex-col divide-y divide-ds-border animate-fade-in" aria-live="polite">
          {matches.map((p) => (
            <li key={p.id} className="flex items-center gap-ds-3 py-ds-3">
              <div className="flex-1 min-w-0">
                <p className="ds-body-strong text-ds-text-primary truncate">{p.name}</p>
                <p className="ds-caption text-ds-text-secondary truncate">{p.address}</p>
              </div>
              {p.is_claimed === false ? (
                <ClaimButton providerId={p.id} label={t("business.claim")} className="h-ds-8 px-ds-4 rounded-ds-full bg-ds-interactive ds-label text-ds-text-inverse shrink-0" />
              ) : (
                <span className="ds-caption text-ds-text-secondary shrink-0">{t("business.claimed")}</span>
              )}
            </li>
          ))}
          {matches.length === 0 && <li className="ds-body text-ds-text-secondary py-ds-2">{t("business.find_none")}</li>}
        </ul>
      )}
    </div>
  );
}
