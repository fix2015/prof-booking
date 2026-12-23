import { CalendarHeart, Scissors, Store } from "lucide-react";
import { t } from "@/i18n";

export type SignUpRole = "client" | "business" | "pro";

export function RoleChooser({ value, onChange }: Readonly<{ value: SignUpRole; onChange: (role: SignUpRole) => void }>) {
  const roles = [
    { role: "client" as const, label: t("auth.role_client"), Icon: CalendarHeart },
    { role: "business" as const, label: t("auth.role_business"), Icon: Store },
    { role: "pro" as const, label: t("auth.role_pro"), Icon: Scissors },
  ];
  return (
    <fieldset>
      <legend className="ds-h4 text-ds-text-primary mb-ds-3">{t("auth.role_question")}</legend>
      <div className="grid grid-cols-3 gap-ds-2">
        {roles.map(({ role, label, Icon }) => {
          const active = role === value;
          return (
            <button
              key={role}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(role)}
              className={`flex flex-col items-center justify-center gap-ds-2 rounded-ds-xl border px-ds-1 py-ds-3 ds-label text-center transition-colors ${
                active
                  ? "bg-ds-interactive border-ds-interactive text-ds-text-inverse"
                  : "bg-ds-bg-primary border-ds-border text-ds-text-primary hover:border-ds-border-strong"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
