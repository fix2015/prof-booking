import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { reviewsApi } from "@/api/reviews";
import { uploadsApi } from "@/api/uploads";
import { Spinner } from "@/components/ui/spinner";
import type { AnyBooking } from "@/hooks/useClientBookings";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";

/** Review of a completed visit, opened from the booking itself. */
export function ReviewModal({ booking, onClose }: Readonly<{ booking: AnyBooking; onClose: () => void }>) {
  const queryClient = useQueryClient();
  const [clientName, setClientName] = useState(booking.client_name);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const submitMutation = useMutation({
    mutationFn: () =>
      reviewsApi.create({
        session_id: booking.session_id,
        client_phone: booking.client_phone,
        confirmation_code: booking.confirmation_code,
        client_name: clientName.trim(),
        rating,
        comment: comment || undefined,
        images: images.length > 0 ? images : undefined,
      }),
    onSuccess: () => {
      toast({ title: t("reviews.submitted") });
      for (const key of ["client-bookings", "client-reviews", "reviews", "professional-stats"]) void queryClient.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (e: { response?: { data?: { detail?: string } } }) =>
      toast({ title: t("common.error"), description: e?.response?.data?.detail, variant: "destructive" }),
  });

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    const remaining = 3 - images.length;
    if (remaining <= 0) return;
    setUploading(true);
    try {
      const urls = await uploadsApi.uploadImages(Array.from(files).slice(0, remaining), 1200);
      setImages((prev) => [...prev, ...urls].slice(0, 3));
    } catch {
      toast({ title: t("reviews.upload_failed"), variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50">
      <div className="bg-ds-bg-primary w-full max-w-[768px] rounded-t-ds-2xl">
        <div className="flex items-center justify-between px-ds-4 py-ds-4 border-b border-ds-border">
          <div>
            <p className="ds-h4 text-ds-text-primary">{t("reviews.write_title")}</p>
            <p className="ds-caption text-ds-text-secondary">{[booking.professional_name, booking.provider_name].filter(Boolean).join(" · ")}</p>
          </div>
          <button aria-label={t("common.close")} onClick={onClose} className="w-8 h-8 flex items-center justify-center text-ds-text-secondary">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2 2L14 14M14 2L2 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="p-ds-4 flex flex-col gap-ds-4">
          {/* Star rating */}
          <div>
            <p className="ds-label text-ds-text-secondary mb-ds-2">{t("reviews.rating_label")}</p>
            <div className="flex gap-ds-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button aria-label={t("reviews.rate_n", { n: s })}
                  key={s}
                  type="button"
                  onMouseEnter={() => setHoverRating(s)}
                  onMouseLeave={() => setHoverRating(0)}
                  onClick={() => setRating(s)}
                >
                  <svg width="32" height="32" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M8 1L9.854 5.854H15L10.573 8.646L12.427 13.5L8 10.708L3.573 13.5L5.427 8.646L1 5.854H6.146L8 1Z"
                      fill={s <= (hoverRating || rating) ? "var(--ds-feedback-rating)" : "var(--ds-border-strong)"}
                    />
                  </svg>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="ds-label text-ds-text-secondary mb-ds-1">{t("reviews.name_label")}</p>
            <input
              placeholder={t("reviews.name_placeholder")}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full h-[44px] px-ds-3 bg-ds-bg-secondary border border-ds-border rounded-ds-xl ds-body text-ds-text-primary placeholder:text-ds-text-disabled outline-none focus:border-ds-interactive"
            />
          </div>

          <div>
            <p className="ds-label text-ds-text-secondary mb-ds-1">{t("reviews.comment_label")}</p>
            <textarea
              className="w-full px-ds-3 py-ds-2 bg-ds-bg-secondary border border-ds-border rounded-ds-xl ds-body text-ds-text-primary placeholder:text-ds-text-disabled outline-none focus:border-ds-interactive resize-none"
              rows={3}
              placeholder={t("reviews.comment_placeholder")}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          <div>
            <p className="ds-label text-ds-text-secondary mb-ds-2">{t("reviews.photos_label")}</p>
            <div className="flex gap-ds-2 flex-wrap">
              {images.map((url, i) => (
                <div key={i} className="relative">
                  <img src={url} alt="" className="h-[72px] w-[72px] object-cover rounded-ds-xl border border-ds-border" />
                  <button aria-label={t("common.remove")}
                    onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute -top-1 -right-1 w-5 h-5 bg-ds-bg-primary border border-ds-border rounded-ds-full flex items-center justify-center"
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              ))}
              {images.length < 3 && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="h-[72px] w-[72px] border border-dashed border-ds-border rounded-ds-xl flex flex-col items-center justify-center gap-[4px] text-ds-text-disabled"
                >
                  {uploading ? <Spinner size="sm" /> : (
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                      <path d="M10 4V16M4 10H16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  )}
                  <span className="ds-caption">{t("reviews.add_photo")}</span>
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
          </div>
        </div>

        <div className="flex gap-ds-3 px-ds-4 pb-ds-6 pt-ds-2 border-t border-ds-border">
          <button
            onClick={onClose}
            className="flex-1 h-[48px] border border-ds-border rounded-ds-2xl ds-body text-ds-text-primary"
          >
            {t("reviews.cancel")}
          </button>
          <button
            disabled={!clientName.trim() || rating === 0 || submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
            className="flex-1 h-[48px] bg-ds-interactive rounded-ds-2xl ds-body text-ds-text-inverse disabled:bg-ds-bg-secondary disabled:text-ds-text-disabled"
          >
            {submitMutation.isPending ? t("reviews.submitting") : t("reviews.submit")}
          </button>
        </div>
      </div>
    </div>
  );
}
