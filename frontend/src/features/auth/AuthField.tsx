import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { t } from "@/i18n";

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
}

/** Labelled input with an inline error; password fields can be revealed. */
export function AuthField({ label, value, onChange, error, hint, optional, type = "text", ...input }: Props) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="block mb-ds-1 ds-label text-ds-text-secondary">
        {label}
        {optional && <span className="ds-caption"> ({t("auth.optional")})</span>}
      </label>
      <div className="relative">
        <input
          {...input}
          id={id}
          type={isPassword && revealed ? "text" : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error || undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`w-full h-ds-12 px-ds-3 ${isPassword ? "pr-ds-12" : ""} bg-ds-bg-primary border rounded-ds-lg ds-body-medium text-ds-text-primary placeholder:text-ds-text-disabled outline-none transition-shadow focus:border-ds-interactive focus:ring-2 focus:ring-ds-border-strong ${
            error ? "border-ds-feedback-error" : "border-ds-border"
          }`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? t("auth.hide_password") : t("auth.show_password")}
            aria-pressed={revealed}
            className="absolute inset-y-0 right-0 w-ds-12 flex items-center justify-center text-ds-text-secondary"
          >
            {revealed ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={`mt-ds-1 ds-caption ${error ? "text-ds-feedback-error" : "text-ds-text-secondary"}`}>{note}</p>
      )}
    </div>
  );
}

export function SubmitButton({ pending, label }: Readonly<{ pending: boolean; label: string }>) {
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="w-full h-ds-12 rounded-ds-lg ds-body-strong bg-ds-interactive text-ds-text-inverse transition-[background-color,transform] hover:bg-ds-interactive-hover active:scale-[0.99] disabled:opacity-60"
    >
      {pending ? "…" : label}
    </button>
  );
}

export function FormError({ message }: Readonly<{ message: string | null }>) {
  if (!message) return null;
  return (
    <p role="alert" className="ds-body-small text-ds-feedback-error bg-ds-feedback-error-bg rounded-ds-lg px-ds-3 py-ds-2 animate-fade-in">
      {message}
    </p>
  );
}
