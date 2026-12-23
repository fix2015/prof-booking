import { Clock } from "lucide-react";
import type { AvailableSlot, Provider } from "@/types";
import { t } from "@/i18n";
import { relativeDay } from "@/utils/slots";
import { SampleBadge } from "@/components/mobile/SampleBadge";
import { MobileAvatar } from "./MobileAvatar";
import { StarRating } from "./StarRating";

interface Props {
  provider: Provider;
  variant?: "default" | "compact" | "list";
  saved?: boolean;
  onToggleSave?: (id: number) => void;
  onClick?: (id: number) => void;
  /** When a service is selected, pass its price here */
  servicePrice?: number;
  /** First free slots (today/tomorrow) shown as one-tap chips on the list variant. */
  nextSlots?: AvailableSlot[];
  onSlotSelect?: (slot: AvailableSlot) => void;
}

function slotLabel(slot: AvailableSlot): { day: string; time: string } {
  const rel = relativeDay(slot.slot_date);
  const day = rel === "today" ? t("slots.today") : rel === "tomorrow" ? t("slots.tomorrow") : slot.slot_date;
  return { day, time: slot.start_time.slice(0, 5) };
}

/** Real rating from visible reviews ("New" when there are none) + distance when known. */
function RatingMeta({ provider }: { provider: Provider }) {
  const count = provider.review_count ?? 0;
  const badge = provider.is_claimed === false ? t("listing.no_online") : t("providers.new");
  return (
    <>
      {count > 0 && provider.avg_rating != null ? (
        <span className="inline-flex items-center gap-[6px]" aria-label={t("providers.rating_aria", { rating: provider.avg_rating.toFixed(1), count })}>
          <StarRating rating={provider.avg_rating} size="sm" />
          <span className="ds-caption text-ds-text-muted" aria-hidden>{provider.avg_rating.toFixed(1)} ({count})</span>
        </span>
      ) : (
        <span className="ds-caption text-ds-text-muted">{badge}</span>
      )}
      {provider.distance_km != null && (
        <span className="ds-caption text-ds-text-muted">· {t("providers.distance", { km: provider.distance_km < 10 ? provider.distance_km.toFixed(1) : Math.round(provider.distance_km) })}</span>
      )}
    </>
  );
}

function NextSlots({ slots, onSelect }: { slots: AvailableSlot[]; onSelect?: (slot: AvailableSlot) => void }) {
  return (
    <div className="flex items-center gap-ds-1 flex-wrap" aria-label={t("slots.next_available")}>
      <Clock className="h-3.5 w-3.5 text-ds-text-muted shrink-0" aria-hidden />
      {slots.map((slot) => {
        const { day, time } = slotLabel(slot);
        return (
          <button
            key={`${slot.slot_date}-${slot.start_time}`}
            type="button"
            onClick={(e) => { e.stopPropagation(); onSelect?.(slot); }}
            aria-label={t("slots.book_at", { day, time })}
            className="h-ds-6 px-ds-2 rounded-ds-full border border-ds-border bg-ds-bg-primary ds-badge text-ds-text-primary active:bg-ds-bg-tertiary"
          >
            {day} {time}
          </button>
        );
      })}
    </div>
  );
}

export function ProviderCard({ provider, variant = "default", saved = false, onToggleSave, onClick, servicePrice, nextSlots, onSlotSelect }: Props) {
  // worker_payment_amount is what staff are paid, never a client price
  const priceLabel = servicePrice != null ? `£${servicePrice}` : null;
  if (variant === "list") {
    return (
      <div
        className="relative bg-ds-bg-primary rounded-ds-xl shadow-sm cursor-pointer animate-rise-in transition-shadow hover:shadow-md active:opacity-90 flex items-center gap-ds-3 px-ds-3 py-[14px] min-h-[100px]"
        onClick={() => onClick?.(provider.id)}
      >
        {/* Avatar 72×72 with rounded-lg corners (10px) */}
        <MobileAvatar
          name={provider.name}
          imageUrl={provider.logo_url ?? undefined}
          size="xl"
          shape="rounded"
        />

        {/* Info */}
        <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
          <p className="ds-body-strong text-ds-text-primary truncate">{provider.name}</p>
          {provider.address && <p className="ds-caption text-ds-text-secondary truncate">{provider.address}</p>}
          {provider.is_demo && <SampleBadge className="self-start" />}
          {provider.category && (
            <span className="self-start bg-ds-bg-tertiary rounded-ds-xs px-ds-2 py-[3px] ds-badge text-ds-text-secondary">
              {provider.category}
            </span>
          )}
          {/* Meta row: star rating + spacer + price pill */}
          <div className="flex items-center gap-[6px]">
            <RatingMeta provider={provider} />
            <div className="flex-1" />
            {priceLabel && (
              <span className="bg-ds-interactive rounded-ds-full px-[10px] py-[4px] ds-label-small text-ds-text-inverse">
                {priceLabel}
              </span>
            )}
          </div>
          {nextSlots && nextSlots.length > 0 && <NextSlots slots={nextSlots} onSelect={onSlotSelect} />}
        </div>

        {/* Heart */}
        <div className="absolute top-[10px] right-[10px]">
          <HeartButton saved={saved} onToggle={() => onToggleSave?.(provider.id)} />
        </div>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        className="flex items-center gap-ds-3 px-ds-4 py-ds-3 bg-ds-bg-primary border-b border-ds-border cursor-pointer active:bg-ds-bg-secondary"
        onClick={() => onClick?.(provider.id)}
      >
        <MobileAvatar name={provider.name} imageUrl={provider.logo_url ?? undefined} size="md" />
        <div className="flex-1 min-w-0">
          <p className="ds-body-strong text-ds-text-primary truncate">{provider.name}</p>
          {provider.address && (
            <p className="ds-caption text-ds-text-secondary truncate">{provider.address}</p>
          )}
        </div>
        <HeartButton saved={saved} onToggle={() => onToggleSave?.(provider.id)} />
      </div>
    );
  }

  return (
    <div
      className="bg-ds-bg-primary rounded-ds-2xl border border-ds-border overflow-hidden cursor-pointer active:opacity-90"
      onClick={() => onClick?.(provider.id)}
    >
      {/* Hero banner */}
      <div className="h-[120px] bg-ds-avatar-teal relative flex items-center justify-center">
        {provider.logo_url ? (
          <img src={provider.logo_url} alt={provider.name} className="w-full h-full object-cover" />
        ) : (
          <MobileAvatar name={provider.name} size="lg" />
        )}
        <div className="absolute top-ds-2 right-ds-2">
          <HeartButton saved={saved} onToggle={() => onToggleSave?.(provider.id)} />
        </div>
      </div>

      {/* Content */}
      <div className="p-ds-3 flex flex-col gap-[6px]">
        <p className="ds-body-strong text-ds-text-primary">{provider.name}</p>
        {provider.address && (
          <p className="ds-caption text-ds-text-secondary">{provider.address}</p>
        )}
        {provider.category && (
          <span className="inline-flex self-start bg-ds-bg-secondary rounded-ds-full px-ds-2 py-[2px] ds-badge text-ds-text-secondary">
            {provider.category}
          </span>
        )}
        <div className="flex items-center gap-ds-2 mt-[2px]">
          <RatingMeta provider={provider} />
          {priceLabel && (
            <>
              <span className="ds-caption text-ds-text-disabled">·</span>
              <span className="ds-caption text-ds-text-secondary">{priceLabel}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function HeartButton({ saved, onToggle }: { saved: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="w-8 h-8 flex items-center justify-center rounded-ds-full bg-ds-bg-primary shadow-sm"
      aria-label={saved ? t("providers.unsave") : t("providers.save")}
      aria-pressed={saved}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill={saved ? "var(--ds-feedback-saved)" : "none"}>
        <path
          d="M8 13.5L1.5 7C0.8 6.3 0.5 5.3 0.5 4.5C0.5 2.5 2 1 4 1C5 1 6 1.5 7 2.5L8 3.5L9 2.5C10 1.5 11 1 12 1C14 1 15.5 2.5 15.5 4.5C15.5 5.3 15.2 6.3 14.5 7L8 13.5Z"
          stroke={saved ? "var(--ds-feedback-saved)" : "var(--ds-border-strong)"}
          strokeWidth="1.2"
        />
      </svg>
    </button>
  );
}
