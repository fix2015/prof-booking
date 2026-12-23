import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Users, Star, Settings, Trash2, Eye, EyeOff, Activity, Flag } from "lucide-react";
import { adminApi } from "@/api/admin";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { StatsCard } from "@/components/dashboard/StatsCard";
import { toast } from "@/hooks/useToast";
import { cn } from "@/utils/cn";
import { t, type TranslationKey } from "@/i18n";
import { AdminClaims } from "./AdminClaims";
import { AdminOutreach } from "./AdminOutreach";
import type { ReviewReportReason } from "@/api/reviews";

const REPORT_REASON_KEYS: Record<ReviewReportReason, TranslationKey> = {
  spam: "review.report.reason.spam",
  inappropriate: "review.report.reason.inappropriate",
  harassment: "review.report.reason.harassment",
  other: "review.report.reason.other",
};

type Tab = "providers" | "professionals" | "reviews" | "services";

const TABS: { key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "providers", label: "Providers", icon: Building2 },
  { key: "professionals", label: "Professionals", icon: Users },
  { key: "reviews", label: "Reviews", icon: Star },
  { key: "services", label: "Services", icon: Settings },
];

export function AdminPanelPage() {
  const [tab, setTab] = useState<Tab>("providers");
  const qc = useQueryClient();

  const { data: providers = [], isLoading: providersLoading } = useQuery({
    queryKey: ["admin", "providers"],
    queryFn: () => adminApi.listProviders(),
  });

  const { data: professionals = [], isLoading: professionalsLoading } = useQuery({
    queryKey: ["admin", "professionals"],
    queryFn: () => adminApi.listUsers("professional"),
    enabled: tab === "professionals",
  });

  const { data: reviews = [], isLoading: reviewsLoading } = useQuery({
    queryKey: ["admin", "reviews"],
    queryFn: () => adminApi.listReviews(),
    enabled: tab === "reviews",
  });

  const { data: services = [], isLoading: servicesLoading } = useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => adminApi.listServices(),
    enabled: tab === "services",
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => adminApi.listUsers(),
  });

  // ── Mutations ────────────────────────────────────────────────────────────────

  const toggleProvider = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) =>
      adminApi.toggleProvider(id, is_active),
    onSuccess: (_, { is_active }) => {
      qc.invalidateQueries({ queryKey: ["admin", "providers"] });
      toast({ title: is_active ? "Provider activated" : "Provider frozen", variant: "success" });
    },
    onError: () => toast({ title: "Action failed", variant: "destructive" }),
  });

  const deleteProvider = useMutation({
    mutationFn: (id: number) => adminApi.deleteProvider(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "providers"] });
      toast({ title: "Provider deleted", variant: "success" });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });

  const toggleUser = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) =>
      adminApi.toggleUser(id, is_active),
    onSuccess: (_, { is_active }) => {
      qc.invalidateQueries({ queryKey: ["admin", "professionals"] });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      toast({ title: is_active ? "User activated" : "User frozen", variant: "success" });
    },
    onError: () => toast({ title: "Action failed", variant: "destructive" }),
  });

  const deleteUser = useMutation({
    mutationFn: (id: number) => adminApi.deleteUser(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "professionals"] });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      toast({ title: "User deleted", variant: "success" });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });

  const toggleReview = useMutation({
    mutationFn: ({ id, is_published }: { id: number; is_published: boolean }) =>
      adminApi.toggleReview(id, is_published),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
      toast({ title: "Review updated", variant: "success" });
    },
  });

  const { data: reports = [] } = useQuery({
    queryKey: ["admin", "review-reports"],
    queryFn: () => adminApi.listReviewReports(),
    enabled: tab === "reviews",
  });

  const resolveReports = useMutation({
    mutationFn: ({ reportId, review_published }: { reportId: number; review_published: boolean }) =>
      adminApi.updateReviewReport(reportId, { status: "resolved", review_published }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "review-reports"] });
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
      toast({ title: t("review.report.admin.resolved"), variant: "success" });
    },
  });

  const deleteReview = useMutation({
    mutationFn: (id: number) => adminApi.deleteReview(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
      toast({ title: "Review deleted", variant: "success" });
    },
  });

  const toggleService = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) =>
      adminApi.toggleService(id, is_active),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "services"] });
      toast({ title: "Service updated", variant: "success" });
    },
  });

  const deleteService = useMutation({
    mutationFn: (id: number) => adminApi.deleteService(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "services"] });
      toast({ title: "Service deleted", variant: "success" });
    },
  });

  const confirmDelete = (label: string, fn: () => void) => {
    if (window.confirm(`Delete "${label}"? This cannot be undone.`)) fn();
  };

  const ownerCount = allUsers.filter((u) => u.role === "provider_owner").length;
  const professionalCount = allUsers.filter((u) => u.role === "professional").length;

  return (
    <div className="space-y-ds-4 md:space-y-ds-6">
      <h1 className="ds-h2">Platform Administration</h1>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-ds-3 md:gap-ds-4 lg:grid-cols-4">
        <StatsCard title="Total Providers" value={providers.length} icon={Building2} color="slate" />
        <StatsCard title="Total Users" value={allUsers.length} icon={Users} color="blue" />
        <StatsCard title="Provider Owners" value={ownerCount} icon={Users} color="purple" />
        <StatsCard title="Professionals" value={professionalCount} icon={Activity} color="green" />
      </div>

      <AdminClaims />
      <AdminOutreach />

      {/* Tab bar */}
      <div className="flex gap-ds-1 border-b border-ds-border">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              "flex items-center gap-ds-2 px-ds-4 py-ds-2 ds-body-strong border-b-2 transition-colors -mb-px",
              tab === key
                ? "border-ds-interactive text-ds-interactive"
                : "border-transparent text-ds-text-secondary hover:text-ds-text-primary"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* ── Providers tab ─────────────────────────────────────────────────────── */}
      {tab === "providers" && (
        <Card>
          <CardHeader>
            <CardTitle>All Providers ({providers.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {providersLoading ? <Spinner className="mx-auto" /> : (
              <div className="overflow-x-auto">
                <table className="w-full ds-body">
                  <thead>
                    <tr className="border-b border-ds-border text-left text-ds-text-secondary">
                      <th className="pb-ds-2 ds-label-small">ID</th>
                      <th className="pb-ds-2 ds-label-small">Name</th>
                      <th className="pb-ds-2 ds-label-small">Address</th>
                      <th className="pb-ds-2 ds-label-small">Status</th>
                      <th className="pb-ds-2 ds-label-small text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ds-border">
                    {providers.map((p) => (
                      <tr key={p.id} className={cn(!p.is_active && "opacity-50")}>
                        <td className="py-ds-2 text-ds-text-muted">#{p.id}</td>
                        <td className="py-ds-2 ds-body-strong">{p.name}</td>
                        <td className="py-ds-2 text-ds-text-muted ds-caption">{p.address || "—"}</td>
                        <td className="py-ds-2">
                          <Badge variant={p.is_active ? "success" : "secondary"}>
                            {p.is_active ? "Active" : "Frozen"}
                          </Badge>
                        </td>
                        <td className="py-ds-2">
                          <div className="flex items-center gap-ds-1 justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 ds-caption gap-ds-1"
                              disabled={toggleProvider.isPending}
                              onClick={() => toggleProvider.mutate({ id: p.id, is_active: !p.is_active })}
                            >
                              {p.is_active ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {p.is_active ? "Freeze" : "Activate"}
                            </Button>
                            <Button aria-label={t("common.delete")}
                              size="sm"
                              variant="destructive"
                              className="h-7 ds-caption"
                              disabled={deleteProvider.isPending}
                              onClick={() => confirmDelete(p.name, () => deleteProvider.mutate(p.id))}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {providers.length === 0 && (
                      <tr><td colSpan={5} className="py-ds-8 text-center text-ds-text-secondary">No providers</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Professionals tab ─────────────────────────────────────────────────── */}
      {tab === "professionals" && (
        <Card>
          <CardHeader>
            <CardTitle>All Professionals ({professionals.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {professionalsLoading ? <Spinner className="mx-auto" /> : (
              <div className="overflow-x-auto">
                <table className="w-full ds-body">
                  <thead>
                    <tr className="border-b border-ds-border text-left text-ds-text-secondary">
                      <th className="pb-ds-2 ds-label-small">ID</th>
                      <th className="pb-ds-2 ds-label-small">Email</th>
                      <th className="pb-ds-2 ds-label-small">Status</th>
                      <th className="pb-ds-2 ds-label-small text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ds-border">
                    {professionals.map((u) => (
                      <tr key={u.id} className={cn(!u.is_active && "opacity-50")}>
                        <td className="py-ds-2 text-ds-text-muted">#{u.id}</td>
                        <td className="py-ds-2">{u.email}</td>
                        <td className="py-ds-2">
                          <Badge variant={u.is_active ? "success" : "secondary"}>
                            {u.is_active ? "Active" : "Frozen"}
                          </Badge>
                        </td>
                        <td className="py-ds-2">
                          <div className="flex items-center gap-ds-1 justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 ds-caption gap-ds-1"
                              disabled={toggleUser.isPending}
                              onClick={() => toggleUser.mutate({ id: u.id, is_active: !u.is_active })}
                            >
                              {u.is_active ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {u.is_active ? "Freeze" : "Activate"}
                            </Button>
                            <Button aria-label={t("common.delete")}
                              size="sm"
                              variant="destructive"
                              className="h-7 ds-caption"
                              disabled={deleteUser.isPending}
                              onClick={() => confirmDelete(u.email, () => deleteUser.mutate(u.id))}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {professionals.length === 0 && (
                      <tr><td colSpan={4} className="py-ds-8 text-center text-ds-text-secondary">No professionals</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Reviews tab ───────────────────────────────────────────────────────── */}
      {tab === "reviews" && (
        <Card className="mb-ds-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-ds-2">
              <Flag className="h-4 w-4" aria-hidden /> {t("review.report.admin.title", { count: reports.length })}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y divide-ds-border">
            {reports.length === 0 && <p className="ds-body text-ds-text-secondary">{t("review.report.admin.empty")}</p>}
            {reports.map((rep) => (
              <div key={rep.id} className="py-ds-2 flex flex-col sm:flex-row sm:items-start justify-between gap-ds-3">
                <div className="min-w-0">
                  <p className="ds-body-strong flex flex-wrap items-center gap-ds-2">
                    <Badge variant="secondary">{t(REPORT_REASON_KEYS[rep.reason])}</Badge>
                    <span>#{rep.review.id} · {rep.review.client_name} {"★".repeat(rep.review.rating)}</span>
                    {(rep.review.hidden_by_reports || !rep.review.is_published) && (
                      <span className="ds-caption text-ds-text-muted">
                        {t("review.report.admin.hidden", { count: rep.review.open_reports })}
                      </span>
                    )}
                  </p>
                  <p className="ds-caption text-ds-text-secondary">{rep.review.comment || "—"}</p>
                  {rep.note && <p className="ds-caption text-ds-text-primary">“{rep.note}”</p>}
                  <p className="ds-caption text-ds-text-muted">
                    {t("review.report.admin.reporter", { email: rep.reporter_email ?? "—" })} · {new Date(rep.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-ds-1 shrink-0">
                  <Button size="sm" variant="outline" className="ds-caption" disabled={resolveReports.isPending}
                    onClick={() => resolveReports.mutate({ reportId: rep.id, review_published: true })}>
                    {t("review.report.admin.keep")}
                  </Button>
                  <Button size="sm" variant="destructive" className="ds-caption" disabled={resolveReports.isPending}
                    onClick={() => resolveReports.mutate({ reportId: rep.id, review_published: false })}>
                    {t("review.report.admin.hide")}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {tab === "reviews" && (
        <Card>
          <CardHeader>
            <CardTitle>All Reviews ({reviews.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {reviewsLoading ? <Spinner className="mx-auto" /> : (
              <div className="overflow-x-auto">
                <table className="w-full ds-body">
                  <thead>
                    <tr className="border-b border-ds-border text-left text-ds-text-secondary">
                      <th className="pb-ds-2 ds-label-small">ID</th>
                      <th className="pb-ds-2 ds-label-small">Client</th>
                      <th className="pb-ds-2 ds-label-small">Rating</th>
                      <th className="pb-ds-2 ds-label-small">Comment</th>
                      <th className="pb-ds-2 ds-label-small">Status</th>
                      <th className="pb-ds-2 ds-label-small text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ds-border">
                    {reviews.map((r) => (
                      <tr key={r.id} className={cn(!r.is_published && "opacity-50")}>
                        <td className="py-ds-2 text-ds-text-muted">#{r.id}</td>
                        <td className="py-ds-2 ds-body-strong">{r.client_name}</td>
                        <td className="py-ds-2">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</td>
                        <td className="py-ds-2 ds-caption text-ds-text-secondary max-w-[200px] truncate">
                          {r.comment || "—"}
                        </td>
                        <td className="py-ds-2">
                          <Badge variant={r.is_published ? "success" : "secondary"}>
                            {r.is_published ? "Published" : "Hidden"}
                          </Badge>
                        </td>
                        <td className="py-ds-2">
                          <div className="flex items-center gap-ds-1 justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 ds-caption gap-ds-1"
                              disabled={toggleReview.isPending}
                              onClick={() => toggleReview.mutate({ id: r.id, is_published: !r.is_published })}
                            >
                              {r.is_published ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {r.is_published ? "Hide" : "Show"}
                            </Button>
                            <Button aria-label={t("common.delete")}
                              size="sm"
                              variant="destructive"
                              className="h-7 ds-caption"
                              disabled={deleteReview.isPending}
                              onClick={() => confirmDelete(`review #${r.id}`, () => deleteReview.mutate(r.id))}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {reviews.length === 0 && (
                      <tr><td colSpan={6} className="py-ds-8 text-center text-ds-text-secondary">No reviews</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Services tab ──────────────────────────────────────────────────────── */}
      {tab === "services" && (
        <Card>
          <CardHeader>
            <CardTitle>All Services ({services.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {servicesLoading ? <Spinner className="mx-auto" /> : (
              <div className="overflow-x-auto">
                <table className="w-full ds-body">
                  <thead>
                    <tr className="border-b border-ds-border text-left text-ds-text-secondary">
                      <th className="pb-ds-2 ds-label-small">ID</th>
                      <th className="pb-ds-2 ds-label-small">Name</th>
                      <th className="pb-ds-2 ds-label-small">Provider</th>
                      <th className="pb-ds-2 ds-label-small">Price</th>
                      <th className="pb-ds-2 ds-label-small">Status</th>
                      <th className="pb-ds-2 ds-label-small text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ds-border">
                    {services.map((s) => (
                      <tr key={s.id} className={cn(!s.is_active && "opacity-50")}>
                        <td className="py-ds-2 text-ds-text-muted">#{s.id}</td>
                        <td className="py-ds-2 ds-body-strong">{s.name}</td>
                        <td className="py-ds-2 text-ds-text-secondary">Provider #{s.provider_id}</td>
                        <td className="py-ds-2">£{s.price}</td>
                        <td className="py-ds-2">
                          <Badge variant={s.is_active ? "success" : "secondary"}>
                            {s.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="py-ds-2">
                          <div className="flex items-center gap-ds-1 justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 ds-caption gap-ds-1"
                              disabled={toggleService.isPending}
                              onClick={() => toggleService.mutate({ id: s.id, is_active: !s.is_active })}
                            >
                              {s.is_active ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {s.is_active ? "Disable" : "Enable"}
                            </Button>
                            <Button aria-label={t("common.delete")}
                              size="sm"
                              variant="destructive"
                              className="h-7 ds-caption"
                              disabled={deleteService.isPending}
                              onClick={() => confirmDelete(s.name, () => deleteService.mutate(s.id))}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {services.length === 0 && (
                      <tr><td colSpan={6} className="py-ds-8 text-center text-ds-text-secondary">No services</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
