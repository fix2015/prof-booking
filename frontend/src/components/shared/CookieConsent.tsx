import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { t } from "@/i18n";

const COOKIE_KEY = "probook_cookie_consent";

/** One compact row, so it never hides the form or button a visitor came for. */
export function CookieConsent() {
  const [answered, setAnswered] = useState(() => ["accepted", "rejected"].includes(localStorage.getItem(COOKIE_KEY) ?? ""));
  const ref = useRef<HTMLDivElement>(null);

  // Room at the end of the page, so its last button can be scrolled clear of the banner
  useEffect(() => {
    if (answered || !ref.current) return;
    document.body.style.paddingBottom = `${ref.current.offsetHeight}px`;
    return () => { document.body.style.paddingBottom = ""; };
  }, [answered]);

  if (answered) return null;
  const answer = (value: "accepted" | "rejected") => {
    localStorage.setItem(COOKIE_KEY, value);
    setAnswered(true);
  };
  const button = "flex-1 sm:flex-none h-ds-8 px-ds-4 rounded-ds-md border border-ds-border ds-label text-ds-text-primary hover:bg-ds-bg-tertiary";
  return (
    <div ref={ref} role="region" aria-label={t("cookies.title")} className="print:hidden fixed bottom-0 inset-x-0 z-40 bg-ds-bg-primary border-t border-ds-border shadow-lg px-ds-4 py-ds-2 pb-[max(8px,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-[768px] flex flex-wrap items-center gap-ds-2">
        <p className="flex-1 min-w-[240px] ds-caption text-ds-text-secondary">
          {t("cookies.body")} <Link to="/privacy" className="underline text-ds-text-primary">{t("cookies.policy")}</Link>
        </p>
        <div className="flex gap-ds-2 w-full sm:w-auto">
          <button type="button" onClick={() => answer("rejected")} className={button}>{t("cookies.reject")}</button>
          <button type="button" onClick={() => answer("accepted")} className={button}>{t("cookies.accept")}</button>
        </div>
      </div>
    </div>
  );
}
