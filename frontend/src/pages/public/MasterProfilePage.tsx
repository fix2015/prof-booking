import { useParams, useNavigate } from "react-router-dom";
import { SampleBadge } from "@/components/mobile/SampleBadge";
import { useQuery, useMutation } from "@tanstack/react-query";
import { professionalsApi } from "@/api/masters";
import { reviewsApi } from "@/api/reviews";
import { AppHeader } from "@/components/mobile/AppHeader";
import { MobileAvatar } from "@/components/mobile/MobileAvatar";
import { StarRating } from "@/components/mobile/StarRating";
import { useAuthContext } from "@/context/AuthContext";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";
import type { Review } from "@/types";
import { ReviewModeration } from "@/components/shared/ReviewModeration";
import { useReviewModeration } from "@/hooks/useReviewModeration";

export function MasterProfilePage() {
  const { professionalId, masterId } = useParams<{ professionalId?: string; masterId?: string }>();
  const navigate = useNavigate();
  const id = Number(professionalId || masterId);
  const { role } = useAuthContext();

  const { data: professional, isLoading } = useQuery({
    queryKey: ["professional", id],
    queryFn: () => professionalsApi.getById(id),
    enabled: !!id,
  });

  const { data: stats } = useQuery({
    queryKey: ["professional-stats", id],
    queryFn: () => reviewsApi.masterStats(id).then((r) => r.data),
    enabled: !!id,
  });

  const moderation = useReviewModeration();
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews", "professional", id],
    queryFn: () => reviewsApi.list({ professional_id: id }).then((r) => r.data),
    enabled: !!id,
  });

  const inviteMutation = useMutation({
    mutationFn: () => professionalsApi.sendInvite(id),
    onSuccess: () => toast({ title: t("professionals.invite_sent") }),
    onError: (e: { response?: { data?: { detail?: string } } }) =>
      toast({ title: t("professionals.invite_failed"), description: e?.response?.data?.detail, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div className="max-w-[768px] mx-auto flex flex-col">
        <AppHeader variant="back-title" title={t("professionals.loading")} />
        <div className="p-ds-4 flex flex-col items-center gap-ds-4">
          <div className="w-[72px] h-[72px] rounded-ds-full bg-ds-bg-secondary animate-pulse" />
          <div className="h-6 w-32 bg-ds-bg-secondary rounded-ds-md animate-pulse" />
        </div>
      </div>
    );
  }

  if (!professional) {
    return (
      <div className="max-w-[768px] mx-auto flex flex-col items-center justify-center min-h-[300px] gap-ds-3 p-ds-6">
        <p className="ds-body text-ds-text-secondary">{t("professionals.not_found")}</p>
        <button onClick={() => navigate(-1)} className="ds-body-small text-ds-interactive">{t("professionals.go_back")}</button>
      </div>
    );
  }

  const activeProviders = professional.professional_providers?.filter((pp) => pp.status === "active") ?? [];

  return (
    <div className="max-w-[768px] mx-auto min-h-screen flex flex-col bg-ds-bg-secondary">
      <AppHeader variant="back-title" title={professional.name} />

      {/* Profile header */}
      <div className="bg-ds-bg-primary px-ds-4 pt-ds-6 pb-ds-4 flex flex-col items-center gap-ds-3 border-b border-ds-border">
        <MobileAvatar name={professional.name} size="xl" imageUrl={professional.avatar_url ?? undefined} />
        <div className="text-center">
          <h1 className="ds-h1 text-ds-text-primary">{professional.name}</h1>
          {professional.is_demo && <SampleBadge className="mt-ds-1" />}
          <div className="flex items-center justify-center gap-ds-2 mt-ds-1">
            {professional.nationality && (
              <span className="ds-body-small text-ds-text-secondary">{professional.nationality}</span>
            )}
            {professional.experience_years != null && (
              <span className="ds-body-small text-ds-text-secondary">
                · {professional.experience_years}y exp
              </span>
            )}
          </div>
        </div>

        {stats && stats.total_reviews > 0 && (
          <div className="flex items-center gap-ds-2">
            <StarRating rating={stats.average_rating} size="sm" />
            <span className="ds-body-small text-ds-text-secondary">
              {stats.average_rating.toFixed(1)} {t("reviews.count", { count: stats.total_reviews })}
            </span>
          </div>
        )}

        {activeProviders.length > 0 && (
          <div className="flex flex-wrap gap-ds-2 justify-center">
            {activeProviders.map((pp) => (
              <button
                key={pp.id}
                onClick={() => navigate(`/providers/${pp.provider_id}`)}
                className="bg-ds-bg-secondary rounded-ds-full px-ds-3 py-[4px] ds-caption text-ds-text-secondary border border-ds-border"
              >
                {pp.provider?.name ?? "Provider"}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bio */}
      {professional.bio && (
        <div className="bg-ds-bg-primary mt-ds-3 px-ds-4 py-ds-4 border-t border-ds-border">
          <p className="ds-h4 text-ds-text-primary mb-ds-2">{t("professionals.about")}</p>
          <p className="ds-body text-ds-text-secondary">{professional.bio}</p>
        </div>
      )}

      {/* CTA buttons */}
      <div className="px-ds-4 py-ds-4 bg-ds-bg-primary mt-ds-3 border-t border-ds-border flex flex-col gap-ds-3">
        {activeProviders.length > 0 ? (
          <button
            onClick={() => navigate(`/book/${activeProviders[0].provider_id}`)}
            className="w-full h-[48px] bg-ds-interactive rounded-ds-2xl ds-body-large text-ds-text-inverse"
          >
            {t("professionals.book_appointment")}
          </button>
        ) : (
          <button
            onClick={() => navigate("/")}
            className="w-full h-[48px] bg-ds-interactive rounded-ds-2xl ds-body-large text-ds-text-inverse"
          >
            {t("professionals.find_availability")}
          </button>
        )}
        <p className="ds-caption text-ds-text-secondary">{t("reviews.only_visits")}</p>
        {role === "provider_owner" && (
          <button
            disabled={inviteMutation.isPending || inviteMutation.isSuccess}
            onClick={() => inviteMutation.mutate()}
            className="w-full h-[48px] border border-ds-border rounded-ds-2xl ds-body text-ds-text-secondary disabled:text-ds-text-disabled"
          >
            {inviteMutation.isSuccess ? t("professionals.invite_sent") : t("professionals.invite_to_work")}
          </button>
        )}
      </div>

      {/* Reviews */}
      <div className="bg-ds-bg-primary mt-ds-3 border-t border-ds-border pb-ds-4">
        <div className="px-ds-4 pt-ds-4 pb-ds-3 flex items-center justify-between">
          <p className="ds-h4 text-ds-text-primary">{t("professionals.reviews_section")}</p>
          {stats && stats.total_reviews > 0 && (
            <span className="ds-caption text-ds-text-secondary">
              {stats.average_rating.toFixed(1)} · {t("professionals.reviews_total", { count: stats.total_reviews })}
            </span>
          )}
        </div>
        {reviews.length === 0 ? (
          <p className="px-ds-4 ds-body text-ds-text-secondary">{t("professionals.no_reviews")}</p>
        ) : (
          <div className="flex flex-col">
            {reviews.map((review: Review, idx: number) => (
              <ReviewModeration key={review.id} review={review} moderation={moderation}>
              <div
                className={`px-ds-4 py-ds-3 ${idx < reviews.length - 1 ? "border-b border-ds-border" : ""}`}
              >
                <div className="flex items-center justify-between mb-ds-1">
                  <p className="ds-body-strong text-ds-text-primary">{review.client_name}{review.is_demo ? ` · ${t("sample.review")}` : ""}</p>
                  <span className="ds-caption text-ds-text-secondary">
                    {new Date(review.created_at).toLocaleDateString()}
                  </span>
                </div>
                <StarRating rating={review.rating} size="sm" />
                {review.comment && (
                  <p className="ds-body text-ds-text-secondary mt-ds-1">{review.comment}</p>
                )}
              </div>
              </ReviewModeration>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
