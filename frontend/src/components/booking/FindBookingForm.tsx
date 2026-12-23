import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { bookingApi, type BookingLookupResult } from "@/api/booking";
import { AuthField, FormError, SubmitButton } from "@/features/auth/AuthField";
import { t } from "@/i18n";

/** Guest on a new device: the phone number plus the confirmation code opens the booking. */
export function FindBookingForm({ onFound }: Readonly<{ onFound: (booking: BookingLookupResult) => void }>) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const find = useMutation({
    mutationFn: () => bookingApi.find(phone.trim(), [code.trim().replace(/^#/, "").toUpperCase()]),
    onSuccess: (found) => found.forEach(onFound),
  });
  const message = find.isError ? t("common.error") : find.data?.length === 0 ? t("bookings.find_none") : null;
  return (
    <form
      className="mx-ds-4 bg-ds-bg-primary border border-ds-border rounded-ds-xl p-ds-4 flex flex-col gap-ds-3"
      onSubmit={(e) => { e.preventDefault(); find.mutate(); }}
    >
      <p className="ds-h4 text-ds-text-primary">{t("bookings.find_title")}</p>
      <FormError message={message} />
      <AuthField label={t("bookings.phone_label")} type="tel" autoComplete="tel" required value={phone} onChange={setPhone} />
      <AuthField label={t("booking.confirmed.code")} autoComplete="off" autoCapitalize="characters" required value={code} onChange={setCode} />
      <SubmitButton pending={find.isPending} label={t("bookings.find_cta")} />
    </form>
  );
}
