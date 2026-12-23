import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { addDays, format } from "date-fns";
import { calendarApi } from "@/api/calendar";
import { professionalsApi } from "@/api/masters";
import { servicesApi } from "@/api/services";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";
import { siteUrl } from "@/lib/site";
import type { Provider } from "@/types";
import { SetupChecklist } from "./SetupChecklist";
import { ShareLink } from "./ShareLink";

/** Owner dashboard: steps left before the first booking, then the link to share. */
export function OwnerSetup({ provider }: Readonly<{ provider: Provider }>) {
  const queryClient = useQueryClient();
  const from = format(new Date(), "yyyy-MM-dd");
  const to = format(addDays(new Date(), 30), "yyyy-MM-dd");
  const services = useQuery({ queryKey: ["services", "my"], queryFn: () => servicesApi.listMy() });
  const team = useQuery({
    queryKey: ["professionals", "provider", provider.id, "active"],
    queryFn: () => professionalsApi.getProviderProfessionals(provider.id, "active"),
  });
  const days = useQuery({
    queryKey: ["available-dates", provider.id, from, to, 15, undefined],
    queryFn: () => calendarApi.getAvailableDates(provider.id, from, to, 15),
    staleTime: 0,
  });
  const joinTeam = useMutation({
    mutationFn: professionalsApi.joinOwnProvider,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ["professionals"] }),
      queryClient.invalidateQueries({ queryKey: ["professional"] }),
    ]),
    onError: () => toast({ title: t("common.error"), variant: "destructive" }),
  });

  if (!services.data || !team.data || !days.data) return null;
  const hasTeam = team.data.length > 0;
  const canBeBooked = services.data.length > 0 && hasTeam && days.data.length > 0;
  return (
    <>
      <SetupChecklist
        steps={[
          { label: t("setup.services"), done: services.data.length > 0, href: "/services" },
          {
            label: t("setup.team"), done: hasTeam, href: "/professionals",
            action: { label: t("setup.join_team"), onClick: () => joinTeam.mutate(), pending: joinTeam.isPending },
          },
          { label: t("setup.hours"), done: days.data.length > 0, href: "/calendar?hours=1" },
          { label: t("setup.address"), done: !!provider.address?.trim(), href: "/profile/provider" },
          { label: t("setup.logo"), done: !!provider.logo_url, href: "/profile/provider" },
        ]}
      />
      {canBeBooked && (
        <Card>
          <CardContent className="p-4 pt-4 flex flex-col gap-ds-2">
            <h2 className="ds-h4 text-ds-text-primary">{t("share.title")}</h2>
            <p className="ds-body text-ds-text-secondary">{t("share.body")}</p>
            <ShareLink url={siteUrl(provider.slug ? `/@${provider.slug}` : `/book/${provider.id}`)} />
            {provider.slug && (
              <div className="flex flex-wrap gap-ds-4 ds-body text-ds-interactive underline underline-offset-4">
                <Link to={`/@${provider.slug}`}>{t("share.open")}</Link>
                <Link to={`/print/book/${provider.slug}`}>{t("share.print")}</Link>
                <Link to="/profile/provider">{t("share.change")}</Link>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
