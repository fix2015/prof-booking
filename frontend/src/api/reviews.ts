import { apiClient } from "./client";
import type { Review, ReviewStats } from "@/types";

export type ReviewReportReason = "spam" | "inappropriate" | "harassment" | "other";

export const reviewsApi = {
  list: (params?: { professional_id?: number; provider_id?: number; skip?: number; limit?: number }) =>
    apiClient.get<Review[]>("/reviews/", { params }),

  /** Reviews written by the signed-in client. */
  mine: () => apiClient.get<Review[]>("/reviews/mine").then((r) => r.data),

  /** One review per completed booking, proven by its phone number and confirmation code. */
  create: (data: {
    session_id: number;
    client_name: string;
    client_phone: string;
    confirmation_code: string;
    rating: number;
    comment?: string;
    images?: string[];
  }) => apiClient.post<Review>("/reviews/", data),

  masterStats: (professionalId: number) =>
    apiClient.get<ReviewStats>(`/reviews/stats/professional/${professionalId}`),

  /** Report an objectionable review (App Store guideline 1.2). Requires sign-in; 409 if already reported. */
  report: (reviewId: number, reason: ReviewReportReason, note?: string) =>
    apiClient.post(`/reviews/${reviewId}/report`, { reason, note }),

  togglePublish: (reviewId: number, published: boolean) =>
    apiClient.patch(`/reviews/${reviewId}/publish`, null, { params: { published } }),
};
