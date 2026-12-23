import apiClient from "./client";
import type { BookingConfirmation, SessionStatus } from "@/types";

export interface PublicBookingPayload {
  provider_id: number;
  service_id: number;
  professional_id?: number;
  client_name: string;
  client_phone: string;
  client_email?: string;
  client_notes?: string;
  starts_at: string;
}

export interface BookingLookupResult {
  session_id: number;
  client_name: string;
  client_phone: string;
  provider_id: number;
  provider_name: string;
  provider_address?: string;
  provider_phone?: string;
  service_id?: number | null;
  service_name?: string;
  professional_id?: number;
  professional_name?: string;
  professional_phone?: string;
  starts_at: string;
  ends_at: string;
  price?: number;
  status: SessionStatus;
  reviewed?: boolean;
  cancellation_reason?: string;
  confirmation_code: string;
  created_at: string;
}

export const bookingApi = {
  create: (data: PublicBookingPayload) =>
    apiClient.post<BookingConfirmation>("/booking/", data).then((r) => r.data),

  /** Bookings linked to the signed-in client. */
  listMine: () => apiClient.get<BookingLookupResult[]>("/booking/lookup").then((r) => r.data),

  /** Guest: only the bookings whose confirmation code is known. */
  find: (phone: string, codes: string[]) =>
    apiClient.post<BookingLookupResult[]>("/booking/find", { phone, codes }).then((r) => r.data),

  /** Signed-in client: link bookings made as a guest to the account. */
  claim: (phone: string, codes: string[]) => apiClient.post("/booking/claim", { phone, codes }),

  cancel: (sessionId: number, confirmationCode: string, phone: string, reason?: string) =>
    apiClient
      .post<BookingLookupResult>(`/booking/${sessionId}/cancel`, {
        confirmation_code: confirmationCode,
        phone,
        reason,
      })
      .then((r) => r.data),
};
