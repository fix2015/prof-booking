import apiClient from "./client";
import { ListingClaim, Provider } from "@/types";

export const providersApi = {
  listPublic: (search?: string) =>
    apiClient.get<Provider[]>("/providers/public", { params: search ? { search } : undefined }).then((r) => r.data),

  /** Public providers by id (favourites), in the given order; inactive/unknown ids are skipped. */
  listByIds: (ids: number[]) =>
    apiClient.get<Provider[]>("/providers/public", { params: { ids: ids.join(",") } }).then((r) => r.data),

  getPublic: (id: number) =>
    apiClient.get<Provider>(`/providers/public/${id}`).then((r) => r.data),

  getBySlug: (slug: string) =>
    apiClient.get<Provider>(`/providers/by-slug/${encodeURIComponent(slug)}`).then((r) => r.data),

  getTown: (slug: string) =>
    apiClient.get<{ slug: string; name: string; total: number; types: Record<string, number> }>(`/providers/towns/${slug}`).then((r) => r.data),

  getById: (id: number) =>
    apiClient.get<Provider>(`/providers/${id}`).then((r) => r.data),

  update: (id: number, data: Partial<Provider>) =>
    apiClient.patch<Provider>(`/providers/${id}`, data).then((r) => r.data),

  listAll: () => apiClient.get<Provider[]>("/providers/").then((r) => r.data),

  getMy: () => apiClient.get<Provider>("/providers/my").then((r) => r.data),

  getMyClaim: () => apiClient.get<ListingClaim | null>("/providers/my/claim").then((r) => r.data),

  claim: (id: number) => apiClient.post<ListingClaim>(`/providers/${id}/claim`, {}).then((r) => r.data),

  create: (data: Partial<Provider>) =>
    apiClient.post<Provider>("/providers/", data).then((r) => r.data),

  getCategories: () =>
    apiClient.get<string[]>("/providers/categories").then((r) => r.data),

  search: (params: {
    q?: string;
    address?: string;
    service_name?: string;
    available_date?: string;
    category?: string;
    min_price?: number;
    max_price?: number;
    nationality?: string;
    min_experience?: number;
    sort?: string;
    lat_min?: number;
    lat_max?: number;
    lng_min?: number;
    lng_max?: number;
    min_rating?: number;
    open_now?: boolean;
    now_date?: string;
    now_time?: string;
    lat?: number;
    lng?: number;
    radius_km?: number;
    town?: string;
    business_type?: string;
    skip?: number;
    limit?: number;
  }) =>
    apiClient.get<Provider[]>("/providers/search", { params }).then((r) => r.data),
};

// Backward-compat alias
export const salonsApi = providersApi;
