import { useNavigate } from "react-router-dom";
import { useAuthContext } from "@/context/AuthContext";
import { useClientBookings } from "@/hooks/useClientBookings";
import { FindBookingForm } from "@/components/booking/FindBookingForm";
import { AppHeader } from "@/components/mobile/AppHeader";
import { BookingCard } from "@/components/mobile/BookingCard";
import { t } from "@/i18n";
export function ClientBookingsPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthContext();
  const { upcoming, past, isLoading, addGuestBooking } = useClientBookings();

  const totalCount = upcoming.length + past.length;
  const upcomingCount = upcoming.length;

  const subtitleStr = upcomingCount > 0
    ? t("profile.guest_bookings_count", { count: String(upcomingCount) })
    : t("profile.no_bookings");

  return (
    <div className="max-w-[768px] mx-auto min-h-screen flex flex-col bg-ds-bg-secondary">
      <AppHeader variant="back-title" title={t("profile.my_bookings")} onBack={() => navigate(-1)} />

      {totalCount > 0 && (
        <div className="bg-ds-bg-primary border-b border-ds-border px-ds-4 py-ds-3">
          <p className="ds-caption text-ds-text-secondary">{subtitleStr}</p>
        </div>
      )}

      {isLoading && (
        <div className="flex flex-col gap-ds-2 mt-ds-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-[120px] bg-ds-bg-primary rounded-ds-xl mx-ds-4 animate-pulse" />
          ))}
        </div>
      )}

      {!isLoading && totalCount === 0 && (
        <div className="flex flex-col items-center justify-center flex-1 gap-ds-3 px-ds-6 py-ds-10">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="text-ds-text-muted">
            <rect x="6" y="8" width="36" height="34" rx="4" stroke="currentColor" strokeWidth="2" />
            <path d="M16 4v8M32 4v8M6 20h36" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <p className="ds-body-strong text-ds-text-primary text-center">{t("bookings.none_title")}</p>
          <p className="ds-body text-ds-text-secondary text-center">{t("bookings.none_body")}</p>
          <button
            onClick={() => navigate("/")}
            className="mt-ds-1 h-[44px] px-ds-6 bg-ds-interactive rounded-ds-2xl ds-body-strong text-ds-text-inverse"
          >
            {t("bookings.browse_salons")}
          </button>
        </div>
      )}

      {!isLoading && upcoming.length > 0 && (
        <div className="mt-ds-3">
          <p className="ds-label text-ds-text-secondary px-ds-4 pb-ds-2">{t("bookings.upcoming")}</p>
          <div className="flex flex-col gap-ds-2">
            {upcoming.map((b) => (
              <BookingCard key={b.confirmation_code} b={b} />
            ))}
          </div>
        </div>
      )}

      {!isLoading && past.length > 0 && (
        <div className="mt-ds-3 mb-ds-4">
          <p className="ds-label text-ds-text-secondary px-ds-4 pb-ds-2">{t("bookings.past")}</p>
          <div className="flex flex-col gap-ds-2">
            {past.map((b) => (
              <BookingCard key={b.confirmation_code} b={b} />
            ))}
          </div>
        </div>
      )}

      {!isAuthenticated && !isLoading && (
        <div className="my-ds-4">
          <FindBookingForm onFound={addGuestBooking} />
        </div>
      )}
    </div>
  );
}
