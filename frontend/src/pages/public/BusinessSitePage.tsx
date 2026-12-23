import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Phone } from "lucide-react";
import { providersApi } from "@/api/salons";
import { reviewsApi } from "@/api/reviews";
import { servicesApi } from "@/api/services";
import { MobileAvatar } from "@/components/mobile/MobileAvatar";
import { StarRating } from "@/components/mobile/StarRating";
import { RouteFallback } from "@/components/shared/RouteFallback";
import { PoweredBy } from "@/features/site/PoweredBy";
import { useNextAvailable } from "@/hooks/useBooking";
import { useProviderProfessionalsPublic } from "@/hooks/useMaster";
import { usePageMeta } from "@/hooks/usePageMeta";
import { t } from "@/i18n";
import { formatCurrency } from "@/utils/formatters";
import { bookingPrefillUrl, relativeDay } from "@/utils/slots";

const DAY_LABEL = { today: "slots.today", tomorrow: "slots.tomorrow" } as const;

/** A business's own page, made for an Instagram bio: only their name, work, prices and free times. */
export function BusinessSitePage({ slug }: Readonly<{ slug: string }>) {
  const { data: provider, isLoading } = useQuery({
    queryKey: ["providers", "slug", slug],
    queryFn: () => providersApi.getBySlug(slug),
    retry: false,
  });
  const id = provider?.id ?? 0;
  const { data: team = [] } = useProviderProfessionalsPublic(id);
  const { data: services = [], isLoading: servicesLoading } = useQuery({
    queryKey: ["services", "provider", id], queryFn: () => servicesApi.listByProvider(id), enabled: !!id,
  });
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews", "provider", id], queryFn: () => reviewsApi.list({ provider_id: id }).then((r) => r.data), enabled: !!id,
  });
  const { data: nextSlots } = useNextAvailable(id ? [id] : []);
  usePageMeta(provider?.name, provider && t("page.meta", { name: provider.name }));

  if (isLoading) return <RouteFallback fullScreen />;
  if (!provider) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-ds-3 p-ds-6 text-center">
        <h1 className="ds-h2 text-ds-text-primary">{t("providers.not_found")}</h1>
        <Link to="/" className="ds-body text-ds-interactive underline">{t("providers.back_to_discovery")}</Link>
      </div>
    );
  }

  const slots = nextSlots?.[String(id)] ?? [];
  const photos = team.flatMap((p) => p.photos ?? []).slice(0, 9);
  const about = provider.description || (team.length === 1 ? team[0].bio || team[0].description : "");
  const bookable = services.length > 0;
  const comments = reviews.filter((r) => r.comment).slice(0, 3);

  return (
    <div className="max-w-[768px] mx-auto min-h-screen bg-ds-bg-primary flex flex-col">
      <header className="bg-ds-bg-inverse text-ds-text-inverse px-ds-6 pt-ds-12 pb-ds-8 flex flex-col items-center text-center gap-ds-3 animate-fade-in">
        <MobileAvatar name={provider.name} size="xl" imageUrl={provider.logo_url ?? undefined} />
        <h1 className="ds-display text-balance">{provider.name}</h1>
        {provider.address && <p className="ds-body text-ds-text-disabled">{provider.address}</p>}
        {!!provider.review_count && provider.avg_rating != null && (
          <p className="flex items-center gap-ds-2 ds-body">
            <StarRating rating={provider.avg_rating} size="sm" />
            {provider.avg_rating.toFixed(1)} ({provider.review_count})
          </p>
        )}
        {slots.length > 0 && (
          <div className="flex flex-col items-center gap-ds-2 pt-ds-3">
            <p className="ds-label text-ds-text-disabled">{t("page.next")}</p>
            <div className="flex flex-wrap justify-center gap-ds-2">
              {slots.map((slot) => {
                const day = relativeDay(slot.slot_date);
                const time = slot.start_time.slice(0, 5);
                return (
                  <Link
                    key={slot.slot_date + time}
                    to={bookingPrefillUrl(id, { date: slot.slot_date, time, professionalId: slot.professional_id })}
                    className="h-ds-10 px-ds-4 rounded-ds-full bg-ds-bg-primary text-ds-text-primary ds-body-strong flex items-center transition-transform active:scale-[0.98]"
                  >
                    {day ? t(DAY_LABEL[day]) : slot.slot_date} {time}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      <div className="px-ds-4 sm:px-ds-8 py-ds-6 flex flex-col gap-ds-8">
        {about && <p className="ds-body-large text-ds-text-primary whitespace-pre-line max-w-prose">{about}</p>}

        {bookable && (
          <section>
            <h2 className="ds-h3 text-ds-text-primary pb-ds-2">{t("providers.services_section")}</h2>
            <ul className="divide-y divide-ds-border">
              {services.map((s) => (
                <li key={s.id}>
                  <Link to={`/book/${id}?service_id=${s.id}`} className="flex items-center gap-ds-3 py-ds-3 active:bg-ds-bg-secondary">
                    <span className="flex-1 min-w-0">
                      <span className="block ds-body-strong text-ds-text-primary">{s.name}</span>
                      <span className="block ds-caption text-ds-text-secondary">{t("providers.duration_min", { min: s.duration_minutes })}</span>
                    </span>
                    <span className="ds-body-strong text-ds-text-primary">{formatCurrency(s.price)}</span>
                    <span className="h-ds-8 px-ds-4 rounded-ds-full border border-ds-border-strong ds-label text-ds-text-primary flex items-center">{t("page.book")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!bookable && !servicesLoading && <p className="ds-body text-ds-text-secondary text-center">{t("page.not_ready")}</p>}

        {photos.length > 0 && (
          <section>
            <h2 className="ds-h3 text-ds-text-primary pb-ds-3">{t("page.photos")}</h2>
            <div className="grid grid-cols-3 gap-ds-1">
              {photos.map((p) => (
                <img key={p.id} src={p.image_url} alt={p.caption ?? ""} loading="lazy" className="aspect-square w-full object-cover rounded-ds-md" />
              ))}
            </div>
          </section>
        )}

        {comments.length > 0 && (
          <section>
            <h2 className="ds-h3 text-ds-text-primary pb-ds-2">{t("reviews.title")}</h2>
            <ul className="divide-y divide-ds-border">
              {comments.map((r) => (
                <li key={r.id} className="py-ds-3 flex flex-col gap-ds-1">
                  <StarRating rating={r.rating} size="sm" />
                  <p className="ds-body text-ds-text-primary">{r.comment}</p>
                  <p className="ds-caption text-ds-text-secondary">{r.client_name}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(provider.phone || provider.address) && (
          <section className="flex flex-wrap gap-ds-2">
            {provider.phone && (
              <a href={`tel:${provider.phone}`} className="flex-1 min-w-fit h-ds-12 px-ds-4 rounded-ds-2xl border border-ds-border ds-body-strong text-ds-text-primary flex items-center justify-center gap-ds-2">
                <Phone className="h-4 w-4" aria-hidden />{provider.phone}
              </a>
            )}
            {provider.address && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${provider.name}, ${provider.address}`)}`}
                target="_blank" rel="noreferrer"
                className="flex-1 min-w-fit h-ds-12 px-ds-4 rounded-ds-2xl border border-ds-border ds-body-strong text-ds-text-primary flex items-center justify-center gap-ds-2"
              >
                <MapPin className="h-4 w-4" aria-hidden />{t("page.directions")}
              </a>
            )}
          </section>
        )}
      </div>

      <div className="mt-auto"><PoweredBy /></div>
      {bookable && (
        <div className="sticky bottom-0 bg-ds-bg-primary border-t border-ds-border px-ds-4 pt-ds-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Link to={`/book/${id}`} className="h-ds-12 rounded-ds-2xl bg-ds-interactive text-ds-text-inverse ds-body-strong flex items-center justify-center transition-transform active:scale-[0.98]">
            {t("providers.book_appointment")}
          </Link>
        </div>
      )}
    </div>
  );
}
