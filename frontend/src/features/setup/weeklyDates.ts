import { addDays, format } from "date-fns";

/** Dates (yyyy-MM-dd) of the given weekdays (0 = Monday) in the `weeks` × 7 days starting tomorrow. */
export function weeklyDates(weekdays: number[], weeks: number, today: Date): string[] {
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(today, i + 1))
    .filter((d) => weekdays.includes((d.getDay() + 6) % 7))
    .map((d) => format(d, "yyyy-MM-dd"));
}
