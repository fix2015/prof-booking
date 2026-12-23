import { PoundSterling, Scissors, Users, TrendingUp, Search, CalendarClock } from "lucide-react";
import { t } from "@/i18n";
import { StatsCard } from "@/components/dashboard/StatsCard";
import { SessionsList } from "@/components/dashboard/SessionsList";
import { RevenueChart } from "@/components/dashboard/RevenueChart";
import { Spinner } from "@/components/ui/spinner";
import { ImageUpload } from "@/components/ui/ImageUpload";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { reportsApi } from "@/api/reports";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { providersApi } from "@/api/salons";
import { professionalsApi } from "@/api/masters";
import { sessionsApi } from "@/api/sessions";
import { NoProvider } from "@/features/setup/NoProvider";
import { OwnerSetup } from "@/features/setup/OwnerSetup";
import { addDays, format, subDays } from "date-fns";
import { formatCurrency } from "@/utils/formatters";

export function OwnerDashboardPage() {
  const today = format(new Date(), "yyyy-MM-dd");
  const tomorrow = format(addDays(new Date(), 1), "yyyy-MM-dd");
  const monthAgo = format(subDays(new Date(), 30), "yyyy-MM-dd");

  const { data: provider, error } = useQuery({
    queryKey: ["providers", "my"],
    queryFn: () => providersApi.getMy(),
    retry: false,
  });

  const providerId = provider?.id;

  const qc = useQueryClient();
  const updateProvider = useMutation({
    mutationFn: (logoUrl: string) => providersApi.update(providerId!, { logo_url: logoUrl || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["providers"] }),
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ["reports", "provider", providerId, monthAgo, today],
    queryFn: () => reportsApi.getProviderReport(providerId!, monthAgo, today),
    enabled: !!providerId,
  });

  const { data: team } = useQuery({
    queryKey: ["professionals", "provider", providerId, "active"],
    queryFn: () => professionalsApi.getProviderProfessionals(providerId!, "active"),
    enabled: !!providerId,
  });

  const { data: todaySessions } = useQuery({
    queryKey: ["sessions", "today-owner", providerId],
    queryFn: () => sessionsApi.list({ provider_id: providerId, date_from: today, date_to: tomorrow }),
    enabled: !!providerId,
  });

  if ((error as { response?: { status?: number } } | null)?.response?.status === 404) return <NoProvider />;
  if (isLoading && providerId) return <Spinner className="mx-auto mt-20" />;

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center gap-3">
        <ImageUpload
          currentUrl={provider?.logo_url ?? undefined}
          onUpload={(url) => providerId && updateProvider.mutate(url)}
          shape="square"
          size={64}
          label="Provider Logo"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl md:text-2xl font-bold truncate">{provider?.name ?? "Provider Dashboard"}</h1>
          <p className="text-sm text-muted-foreground">{t("dashboard.last_30")}</p>
        </div>
        <Link to="/find-professionals" className="shrink-0 hidden sm:block">
          <Button variant="outline" size="sm" className="gap-2">
            <Search className="h-4 w-4" /> Find Professionals
          </Button>
        </Link>
      </div>

      {provider && <OwnerSetup provider={provider} />}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <StatsCard
          title="Total Revenue"
          value={formatCurrency(report?.summary.total_revenue ?? 0)}
          icon={PoundSterling}
          color="green"
        />
        <StatsCard
          title="Sessions"
          value={report?.summary.total_sessions ?? 0}
          subtitle={`${report?.summary.completed_sessions ?? 0} completed`}
          icon={Scissors}
          color="slate"
        />
        <StatsCard
          title="Completion Rate"
          value={`${Math.round(
            report?.summary.total_sessions
              ? ((report.summary.completed_sessions) / report.summary.total_sessions) * 100
              : 0
          )}%`}
          icon={TrendingUp}
          color="blue"
        />
        <StatsCard
          title="Active Professionals"
          value={team?.length ?? 0}
          icon={Users}
          color="purple"
        />
      </div>

      {/* Revenue chart */}
      {report && <RevenueChart data={report.daily_revenue} />}

      {/* Today's sessions */}
      <div className="flex justify-end">
        <Link to="/today" className="ds-label text-ds-interactive inline-flex items-center gap-ds-1">
          <CalendarClock className="h-4 w-4" aria-hidden /> {t("today.open")}
        </Link>
      </div>
      <SessionsList
        sessions={todaySessions ?? []}
        title={t("dashboard.today_title")}
        showDate={false}
      />
    </div>
  );
}
