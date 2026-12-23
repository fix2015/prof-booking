import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

/** A link with copy (and, on phones, the system share sheet). */
export function ShareLink({ url }: Readonly<{ url: string }>) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the link stays selectable */ }
  }
  return (
    <div className="flex items-center gap-ds-2">
      <span className="flex-1 min-w-0 truncate select-all ds-body text-ds-text-primary bg-ds-bg-tertiary rounded-ds-md px-ds-3 py-ds-2">{url}</span>
      <Button type="button" size="sm" onClick={copy} className="shrink-0" aria-live="polite">
        {copied ? <Check className="h-4 w-4 mr-ds-1" aria-hidden /> : <Copy className="h-4 w-4 mr-ds-1" aria-hidden />}
        {copied ? t("share.copied") : t("share.copy")}
      </Button>
      {"share" in navigator && (
        <Button type="button" size="sm" variant="outline" aria-label={t("share.title")} className="shrink-0" onClick={() => navigator.share({ url }).catch(() => {})}>
          <Share2 className="h-4 w-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}
