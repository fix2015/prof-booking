import { useState, useCallback } from "react";
import type { BookingConfirmation } from "@/types";

interface GuestProfile {
  name: string;
  phone: string;
  email: string;
}

const PROFILE_KEY = "probook_guest_profile";
const BOOKINGS_KEY = "probook_guest_bookings";

function readProfile(): GuestProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function readGuestBookings(): BookingConfirmation[] {
  try {
    const raw = localStorage.getItem(BOOKINGS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearGuestStorage() {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(BOOKINGS_KEY);
}

/** Bookings are proven by phone + code, so requests go out per phone number. */
export function codesByPhone(bookings: Pick<BookingConfirmation, "client_phone" | "confirmation_code">[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const b of bookings) groups.set(b.client_phone, [...(groups.get(b.client_phone) ?? []), b.confirmation_code]);
  // The API takes at most 50 codes per request
  return [...groups].flatMap(([phone, codes]) =>
    Array.from({ length: Math.ceil(codes.length / 50) }, (_, i): [string, string[]] => [phone, codes.slice(i * 50, (i + 1) * 50)]));
}

export function useGuestSession() {
  const [guestProfile, setGuestProfileState] = useState<GuestProfile | null>(readProfile);
  const [guestBookings, setGuestBookingsState] = useState<BookingConfirmation[]>(readGuestBookings);

  const setGuestProfile = useCallback((profile: GuestProfile) => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    setGuestProfileState(profile);
  }, []);

  const addGuestBooking = useCallback((booking: BookingConfirmation) => {
    setGuestBookingsState((prev) => {
      const updated = [booking, ...prev.filter((b) => b.session_id !== booking.session_id)];
      localStorage.setItem(BOOKINGS_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const clearGuestSession = useCallback(() => {
    clearGuestStorage();
    setGuestProfileState(null);
    setGuestBookingsState([]);
  }, []);

  return { guestProfile, setGuestProfile, guestBookings, addGuestBooking, clearGuestSession };
}
