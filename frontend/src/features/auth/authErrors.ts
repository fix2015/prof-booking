import { t, type TranslationKey } from "@/i18n";

interface ApiError {
  response?: { status: number; data?: { detail?: unknown } };
}

export type FieldErrors = Partial<Record<string, string>>;

export const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks a form before it is sent: `required` fields are filled in, the email and new password are usable. */
export function validateFields(form: Record<string, string>, required: string[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const key of required) if (!form[key]?.trim()) errors[key] = t("auth.err.required");
  if (!errors.email && form.email !== undefined && !EMAIL.test(form.email.trim())) errors.email = t("auth.err.email");
  if (!errors.password && form.password !== undefined && form.password.length < MIN_PASSWORD) errors.password = t("auth.err.password");
  return errors;
}

/** What went wrong with a sign-in or sign-up request, in the user's words. */
export function authErrorKey(err: unknown, action: "signin" | "register" | "invite" | "claim" | "reset"): TranslationKey {
  const response = (err as ApiError).response;
  if (!response) return "auth.err.network";
  const detail = typeof response.data?.detail === "string" ? response.data.detail : "";
  if (response.status === 429) return "auth.err.too_many";
  if (action === "signin" && response.status === 401) return "login.invalid_credentials";
  if (response.status === 409 && /email/i.test(detail)) return "auth.err.email_taken";
  if (action === "claim" && [400, 404, 409].includes(response.status)) return "auth.err.claim";
  if (action === "invite" && [400, 404].includes(response.status)) return "auth.err.invite";
  if (action === "reset" && response.status === 400) return "auth.err.reset";
  if (response.status === 422 && JSON.stringify(response.data?.detail ?? "").includes('"email"')) return "auth.err.email";
  return "common.error";
}
