import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { providersApi } from "@/api/salons";
import { t } from "@/i18n";
import { AuthField } from "./AuthField";

/** Salons a new professional would like to join. Only claimed ones: nobody could approve them elsewhere. */
export function ProviderPicker({ value, onChange }: Readonly<{ value: number[]; onChange: (ids: number[]) => void }>) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data = [] } = useQuery({ queryKey: ["providers", "public"], queryFn: () => providersApi.listPublic() });
  const providers = data.filter((p) => p.is_claimed !== false && !p.is_demo);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const term = search.trim().toLowerCase();
  const matches = providers.filter((p) => !value.includes(p.id) && `${p.name} ${p.address ?? ""}`.toLowerCase().includes(term));

  return (
    <div ref={ref} className="relative">
      <AuthField
        label={t("register.pro.apply_providers")}
        value={search}
        onChange={(v) => { setSearch(v); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder={t("register.pro.search_provider")}
        hint={t("register.pro.apply_hint")}
        autoComplete="off"
      />
      {open && term && (
        <div className="absolute top-full z-10 w-full rounded-ds-lg border border-ds-border bg-ds-bg-primary shadow-lg max-h-48 overflow-y-auto">
          {matches.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => { onChange([...value, p.id]); setSearch(""); setOpen(false); }}
              className="w-full text-left px-ds-3 py-ds-2 hover:bg-ds-bg-secondary flex flex-col"
            >
              <span className="ds-body-strong text-ds-text-primary">{p.name}</span>
              {p.address && <span className="ds-caption text-ds-text-secondary truncate">{p.address}</span>}
            </button>
          ))}
          {matches.length === 0 && <p className="px-ds-3 py-ds-2 ds-body text-ds-text-secondary">{t("register.pro.no_providers")}</p>}
        </div>
      )}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-ds-2 mt-ds-2">
          {value.map((id) => (
            <span key={id} className="inline-flex items-center gap-ds-1 bg-ds-bg-tertiary text-ds-text-primary ds-caption px-ds-2 py-ds-1 rounded-ds-full">
              {providers.find((p) => p.id === id)?.name}
              <button type="button" aria-label={t("common.remove")} onClick={() => onChange(value.filter((v) => v !== id))}>
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
