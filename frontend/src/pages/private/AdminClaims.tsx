import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/api/admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";

/** Owners waiting to take over a listing. Hidden when nobody is waiting. */
export function AdminClaims() {
  const queryClient = useQueryClient();
  const { data: claims = [] } = useQuery({ queryKey: ["admin", "claims"], queryFn: adminApi.listClaims });
  const resolve = useMutation({
    mutationFn: ({ id, approve }: { id: number; approve: boolean }) => adminApi.resolveClaim(id, approve),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
    onError: () => toast({ title: t("common.error"), variant: "destructive" }),
  });
  if (claims.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.claims", { count: claims.length })}</CardTitle>
        <p className="ds-body text-ds-text-secondary">{t("admin.claims_hint")}</p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-ds-border">
          {claims.map((c) => (
            <li key={c.id} className="py-ds-3 flex flex-wrap items-center gap-ds-3">
              <div className="flex-1 min-w-fit">
                <p className="ds-body-strong text-ds-text-primary">{c.provider_name} #{c.provider_id}</p>
                <p className="ds-caption text-ds-text-secondary">{[c.provider_address, c.provider_phone].filter(Boolean).join(" · ")}</p>
                <p className="ds-caption text-ds-text-primary">{[c.user_name, c.user_email, c.user_phone].filter(Boolean).join(" · ")}</p>
                {c.message && <p className="ds-caption text-ds-text-secondary">{c.message}</p>}
              </div>
              <Button size="sm" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: c.id, approve: true })}>{t("admin.approve")}</Button>
              <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: c.id, approve: false })}>{t("admin.reject")}</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
