import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { t } from "@/i18n";

export interface SetupStep {
  label: string;
  done: boolean;
  href: string;
  /** Extra one-tap way to finish the step */
  action?: { label: string; onClick: () => void; pending: boolean };
}

/** What is still missing before clients can book. Disappears when everything is done. */
export function SetupChecklist({ steps }: Readonly<{ steps: SetupStep[] }>) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <Card className="animate-rise-in">
      <CardContent className="p-4 pt-4 flex flex-col gap-ds-3">
        <div className="flex items-baseline justify-between gap-ds-2">
          <h2 className="ds-h4 text-ds-text-primary">{t("setup.title")}</h2>
          <span className="ds-caption text-ds-text-secondary shrink-0">{t("setup.progress", { done, total: steps.length })}</span>
        </div>
        <div className="h-ds-1 rounded-ds-full bg-ds-bg-tertiary overflow-hidden" aria-hidden>
          <div className="h-full w-full origin-left bg-ds-feedback-success transition-transform duration-500" style={{ transform: `scaleX(${done / steps.length})` }} />
        </div>
        <ul className="flex flex-col divide-y divide-ds-border">
          {steps.map(({ label, done: isDone, href, action }) => (
            <li key={label} className="flex items-center gap-ds-3 py-ds-2 min-h-ds-12">
              <span aria-hidden className={`h-ds-5 w-ds-5 shrink-0 rounded-ds-full border flex items-center justify-center ${isDone ? "bg-ds-feedback-success border-ds-feedback-success text-ds-text-inverse" : "border-ds-border-strong"}`}>
                {isDone && <Check className="h-3 w-3" />}
              </span>
              {isDone ? (
                <span className="ds-body text-ds-text-secondary line-through">{label}</span>
              ) : (
                <>
                  <Link to={href} className="flex-1 ds-body-strong text-ds-text-primary flex items-center justify-between gap-ds-2">
                    {label}
                    {!action && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />}
                  </Link>
                  {action && (
                    <button type="button" disabled={action.pending} onClick={action.onClick} className="h-ds-8 px-ds-3 rounded-ds-full bg-ds-interactive ds-label-small text-ds-text-inverse shrink-0 disabled:opacity-60">
                      {action.label}
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
