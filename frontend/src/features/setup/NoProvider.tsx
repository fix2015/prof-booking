import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { providersApi } from "@/api/salons";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { t } from "@/i18n";

/** Owner without a business yet: their claim is being checked, was turned down, or they never had one. */
export function NoProvider() {
  const { data: claim, isLoading } = useQuery({ queryKey: ["providers", "my", "claim"], queryFn: () => providersApi.getMyClaim(), staleTime: 0 });
  if (isLoading) return <Spinner className="mx-auto mt-ds-14" />;
  const pending = claim?.status === "pending";
  const title = pending
    ? t("claim.pending_title", { name: claim.provider_name })
    : claim?.status === "rejected" ? t("claim.rejected_title", { name: claim.provider_name }) : null;
  return (
    <Card className="max-w-xl mx-auto mt-ds-6 animate-rise-in">
      <CardContent className="p-6 pt-6 flex flex-col gap-ds-3">
        <h1 className="ds-h2 text-ds-text-primary">{title ?? t("claim.create_cta")}</h1>
        <p className="ds-body text-ds-text-secondary">{pending ? t("claim.pending_body") : t("claim.create_body")}</p>
        {!pending && (
          <Link to="/profile/provider" className="self-start h-ds-10 px-ds-5 rounded-ds-md bg-ds-interactive text-ds-text-inverse ds-body-strong flex items-center">
            {t("claim.create_cta")}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
