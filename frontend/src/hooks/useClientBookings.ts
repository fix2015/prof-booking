import { useQuery } from "@tanstack/react-query";
import { bookingApi, type BookingLookupResult } from "@/api/booking";
import { useAuthContext } from "@/context/AuthContext";
import { codesByPhone, useGuestSession } from "@/hooks/useGuestSession";
import type { BookingConfirmation } from "@/types";
import { parseBookingTime } from "@/utils/reminders";

export type AnyBooking = BookingLookupResult | BookingConfirmation;

/** The account's bookings when signed in as a client, otherwise the ones made on this device. */
export function useClientBookings() {
  const { isAuthenticated, role } = useAuthContext();
  const { guestBookings, addGuestBooking } = useGuestSession();
  const isClient = isAuthenticated && role === "client";
  const { data, isLoading } = useQuery<BookingLookupResult[]>({
    queryKey: ["client-bookings", isClient ? "me" : guestBookings.map((b) => b.confirmation_code)],
    queryFn: async () => isClient
      ? bookingApi.listMine()
      : (await Promise.all(codesByPhone(guestBookings).map(([phone, codes]) => bookingApi.find(phone, codes)))).flat(),
    enabled: isClient || (!isAuthenticated && guestBookings.length > 0),
    staleTime: 0,
  });

  // Offline, guests still see what this device remembers
  const bookings: AnyBooking[] = data ?? (isAuthenticated ? [] : guestBookings);
  const now = new Date();
  const time = (b: AnyBooking) => parseBookingTime(b.starts_at).getTime();
  const isUpcoming = (b: AnyBooking) => time(b) >= now.getTime() && !("status" in b && b.status === "cancelled");
  return {
    upcoming: bookings.filter(isUpcoming).sort((a, b) => time(a) - time(b)),
    past: bookings.filter((b) => !isUpcoming(b)).sort((a, b) => time(b) - time(a)),
    isLoading,
    addGuestBooking,
  };
}
