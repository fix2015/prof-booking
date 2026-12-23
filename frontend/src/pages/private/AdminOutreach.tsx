import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/api/admin";
import { CategoryChip } from "@/components/mobile/CategoryChip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTownProviders } from "@/hooks/useSalon";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";
import { siteUrl } from "@/lib/site";
import { HOME_TOWN, TOWNS } from "@/lib/towns";
import type { Provider } from "@/types";

const TYPES = ["Nails", "Beauty", "Lashes & Brows", "Hair", "Barber"];

/** The recipients are UK businesses, so the text stays English in every interface language. */
function inviteText(p: Provider): string {
  return `Hi! ${p.name} is listed on ProBook, a new booking site for ${TOWNS[HOME_TOWN]}. Clients can't book you there yet. `
    + `You can take over the page for free and add your services and free times: ${siteUrl(`/claim/${p.id}`)}\n`
    + "Don't want to be listed? Tell me and I'll remove it.";
}

/** Businesses in the launch town that haven't joined yet, each with a printable card and a message. */
export function AdminOutreach() {
  const [type, setType] = useState(TYPES[0]);
  const queryClient = useQueryClient();
  const list = useTownProviders(HOME_TOWN, type);
  const open = list.data?.pages.flat().filter((p) => p.is_claimed === false) ?? [];

  // Freezes rather than deletes: a deleted listing would come back with the next import
  const remove = useMutation({
    mutationFn: (id: number) => adminApi.toggleProvider(id, false),
    onSuccess: () => {
      toast({ title: t("admin.listing_removed"), variant: "success" });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providers"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "providers"] }),
      ]);
    },
    onError: () => toast({ title: t("common.error"), variant: "destructive" }),
  });

  async function copy(p: Provider) {
    try {
      await navigator.clipboard.writeText(inviteText(p));
      toast({ title: t("admin.message_copied"), variant: "success" });
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.outreach", { town: TOWNS[HOME_TOWN] })}</CardTitle>
        <p className="ds-body text-ds-text-secondary">{t("admin.outreach_hint")}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-ds-3">
        <div className="flex gap-ds-2 overflow-x-auto scrollbar-none">
          {TYPES.map((label) => <CategoryChip key={label} label={label} active={type === label} onClick={() => setType(label)} />)}
        </div>
        <ul className="divide-y divide-ds-border">
          {open.map((p) => (
            <li key={p.id} className="py-ds-3 flex flex-wrap items-center gap-ds-3">
              <div className="flex-1 min-w-fit">
                <Link to={`/providers/${p.id}`} className="ds-body-strong text-ds-text-primary underline-offset-4 hover:underline">{p.name}</Link>
                <p className="ds-caption text-ds-text-secondary">{[p.address, p.phone].filter(Boolean).join(" · ")}</p>
              </div>
              <Button size="sm" asChild><Link to={`/print/claim/${p.id}`} target="_blank">{t("admin.print_card")}</Link></Button>
              <Button size="sm" variant="outline" onClick={() => copy(p)}>{t("admin.copy_message")}</Button>
              <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>{t("common.remove")}</Button>
            </li>
          ))}
        </ul>
        {!list.isLoading && open.length === 0 && <p className="ds-body text-ds-text-secondary">{t("admin.outreach_none")}</p>}
        {list.hasNextPage && <Button variant="outline" size="sm" onClick={() => list.fetchNextPage()}>{t("town.more")}</Button>}
      </CardContent>
    </Card>
  );
}
