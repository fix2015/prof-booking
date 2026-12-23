import apiClient from "./client";
import { AuthTokens, User } from "@/types";

export interface LoginPayload {
  email?: string;
  phone?: string;
  password: string;
}

export interface OwnerRegisterPayload {
  email: string;
  phone: string;
  password: string;
  name?: string;
  provider_name?: string;
  provider_address?: string;
  works_there?: boolean;
  claim_provider_id?: number;
}

export interface ProfessionalRegisterPayload {
  email: string;
  name: string;
  phone: string;
  password: string;
  social_links?: Record<string, string>;
  invite_token?: string;
  provider_ids?: number[];
}

// Backward-compat alias
export type MasterRegisterPayload = ProfessionalRegisterPayload;

export interface ClientRegisterPayload {
  email: string;
  phone?: string;
  password: string;
  name?: string;
}

export interface SocialLoginPayload {
  provider: "apple" | "google";
  token: string;
  name?: string;
  authorization_code?: string;
}

export type SocialAuthTokens = AuthTokens & { is_new_user: boolean };

export const authApi = {
  login: (data: LoginPayload) =>
    apiClient.post<AuthTokens>("/auth/login", data).then((r) => r.data),

  registerOwner: (data: OwnerRegisterPayload) =>
    apiClient.post<AuthTokens>("/auth/register/owner", data).then((r) => r.data),

  registerProfessional: (data: ProfessionalRegisterPayload) =>
    apiClient.post<AuthTokens>("/auth/register/professional", data).then((r) => r.data),

  // Backward-compat alias
  registerMaster: (data: ProfessionalRegisterPayload) =>
    apiClient.post<AuthTokens>("/auth/register/professional", data).then((r) => r.data),

  registerClient: (data: ClientRegisterPayload) =>
    apiClient.post<AuthTokens>("/auth/register/client", data).then((r) => r.data),

  logout: () => apiClient.post("/auth/logout"),

  refreshToken: (refresh_token: string) =>
    apiClient.post<AuthTokens>("/auth/refresh", { refresh_token }).then((r) => r.data),

  getMe: () => apiClient.get<User>("/users/me").then((r) => r.data),

  providers: () =>
    apiClient.get<{ apple: boolean; google: boolean; password_reset?: boolean }>("/auth/providers").then((r) => r.data),

  social: (data: SocialLoginPayload) =>
    apiClient.post<SocialAuthTokens>("/auth/social", data).then((r) => r.data),

  forgotPassword: (email: string) => apiClient.post("/auth/password/forgot", { email }),

  resetPassword: (token: string, password: string) => apiClient.post("/auth/password/reset", { token, password }),

  setPassword: (password: string) => apiClient.post("/auth/password", { password }),
};
