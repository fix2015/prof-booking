import { Capacitor } from "@capacitor/core";

/** Absolute link to share outside the app (inside the native shell the origin is not a public address). */
export function siteUrl(path: string): string {
  return (Capacitor.isNativePlatform() ? "https://probooking.app" : window.location.origin) + path;
}
