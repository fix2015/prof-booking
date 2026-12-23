import { t } from "@/i18n";

const TIMES = ["09:30", "10:15", "11:00", "11:45", "13:00", "13:45", "14:30", "15:15", "16:00", "16:45", "17:30", "18:15"];
// Order in which times get taken; the rest stay free
const TAKEN = [5, 0, 7, 2, 10, 8, 3];
const COLOURS = ["bg-ds-avatar-teal", "bg-ds-avatar-purple", "bg-ds-avatar-navy"];

/** A working day filling up with bookings. Decorative: plays once, then holds. */
export function SlotBoard({ slots = 8 }: Readonly<{ slots?: 8 | 12 }>) {
  return (
    <div aria-hidden className="grid grid-cols-4 gap-ds-2">
      {TIMES.slice(0, slots).map((time, i) => {
        const order = TAKEN.indexOf(i);
        return (
          <div key={time} className="relative h-ds-12 overflow-hidden rounded-ds-lg border border-ds-text-muted flex items-center justify-center ds-label text-ds-text-inverse">
            {time}
            {order >= 0 && (
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center animate-slot-fill ${COLOURS[order % COLOURS.length]}`}
                style={{ animationDelay: `${500 + order * 420}ms` }}
              >
                <span className="ds-label-small">{time}</span>
                <span className="ds-tab-label">{t("hero.booked")}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
