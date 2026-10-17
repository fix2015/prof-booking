// Sign in with Apple / Google through @capgo/capacitor-social-login (native on iOS / Android,
// Apple JS + Google OAuth popup on the web). The ID token is verified by the backend (/auth/social).
import { Capacitor } from "@capacitor/core";
import { SocialLogin } from "@capgo/capacitor-social-login";

export type SocialProvider = "apple" | "google";

export interface SocialCredential {
  provider: SocialProvider;
  token: string;
  name?: string;
  authorization_code?: string;
}

const API_BASE = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`;
const GOOGLE_WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID ?? "";
const GOOGLE_IOS_CLIENT_ID = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID ?? "";
const APPLE_SERVICE_ID = import.meta.env.VITE_APPLE_SERVICE_ID ?? "";
const IOS_BUNDLE_ID = "app.probooking.mobile";

export const platform = Capacitor.getPlatform(); // "ios" | "android" | "web"

/** Whether this build has the client ids a provider needs on the current platform. */
export const clientConfigured: Record<SocialProvider, boolean> = {
  // iOS uses the native Sign in with Apple sheet (client id = bundle id); web / Android need the Services ID
  apple: platform === "ios" || !!APPLE_SERVICE_ID,
  google: platform === "ios" ? !!GOOGLE_IOS_CLIENT_ID : !!GOOGLE_WEB_CLIENT_ID,
};

// Apple's return URL (form_post on Android; must also be registered for the web popup)
const appleRedirectUrl = () => new URL(`${API_BASE}/auth/apple/callback`, window.location.origin).href;

let initPromise: Promise<void> | null = null;

/** Initialises the plugin once. Called at app start so the web Google popup can finish its redirect. */
export function initSocialLogin(): Promise<void> {
  if (!initPromise) {
    const options: Parameters<typeof SocialLogin.initialize>[0] = {};
    if (clientConfigured.apple) {
      options.apple = {
        clientId: platform === "ios" ? IOS_BUNDLE_ID : APPLE_SERVICE_ID,
        redirectUrl: platform === "ios" ? "" : appleRedirectUrl(),
        useProperTokenExchange: true,
      };
    }
    if (clientConfigured.google) {
      options.google = {
        webClientId: GOOGLE_WEB_CLIENT_ID,
        iOSClientId: GOOGLE_IOS_CLIENT_ID,
        iOSServerClientId: GOOGLE_WEB_CLIENT_ID,
        mode: "online",
        ...(platform === "web" ? { redirectUrl: `${window.location.origin}/login` } : {}),
      };
    }
    initPromise = Object.keys(options).length
      ? SocialLogin.initialize(options).catch((err: unknown) => {
          initPromise = null;
          throw err;
        })
      : Promise.resolve();
  }
  return initPromise;
}

/** Runs the provider's sign-in UI. Apple only shares the user's name on the first sign-in. */
export async function signInWithProvider(provider: SocialProvider): Promise<SocialCredential> {
  await initSocialLogin();
  if (provider === "apple") {
    const { result } = await SocialLogin.login({ provider: "apple", options: { scopes: ["email", "name"] } });
    const name = [result.profile?.givenName, result.profile?.familyName].filter(Boolean).join(" ");
    return {
      provider,
      token: result.idToken ?? "",
      name: name || undefined,
      authorization_code: result.authorizationCode || undefined,
    };
  }
  const { result } = await SocialLogin.login({ provider: "google", options: {} });
  return { provider, token: "idToken" in result ? result.idToken ?? "" : "" };
}

/** True when the user closed the sign-in sheet / popup themselves (no error message needed). */
export function isCancelled(err: unknown): boolean {
  const e = err as { message?: string; code?: string } | undefined;
  const msg = String(e?.message ?? e?.code ?? err ?? "").toLowerCase();
  return /cancel|closed|1001|dismiss/.test(msg);
}
