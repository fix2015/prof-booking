import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addDays, startOfWeek } from "date-fns";
import { calendarApi } from "@/api/calendar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/useToast";
import { dateLocale, t } from "@/i18n";
import { weeklyDates } from "./weeklyDates";

const WEEKS = 4;
const MONDAY = startOfWeek(new Date(), { weekStartsOn: 1 });

/** Publishes the same hours on the chosen weekdays for the next four weeks. */
export function WeeklyHours({ providerId, onDone }: Readonly<{ providerId: number; onDone: () => void }>) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState([0, 1, 2, 3, 4]); // 0 = Monday
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const publish = useMutation({
    mutationFn: async () => {
      let created = 0;
      for (const slot_date of weeklyDates(days, WEEKS, new Date())) {
        try {
          await calendarApi.createSlot({ provider_id: providerId, slot_date, start_time: start, end_time: end });
          created += 1;
        } catch (err) {
          // Days that already have hours stay as they are; anything else stops here
          if ((err as { response?: { status?: number } }).response?.status !== 409) throw err;
        }
      }
      return created;
    },
    onSuccess: (count) => {
      toast({ title: t("hours.done", { count }), variant: "success" });
      onDone();
    },
    onError: () => toast({ title: t("common.error"), variant: "destructive" }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["work-slots"] });
      void queryClient.invalidateQueries({ queryKey: ["available-dates"] });
    },
  });
  return (
    <Card className="animate-rise-in">
      <CardContent className="p-4 pt-4">
        <form className="flex flex-col gap-ds-3" onSubmit={(e) => { e.preventDefault(); publish.mutate(); }}>
          <div>
            <h2 className="ds-h4 text-ds-text-primary">{t("hours.title")}</h2>
            <p className="ds-body text-ds-text-secondary">{t("hours.body")}</p>
          </div>
          <div className="flex flex-wrap gap-ds-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => {
              const on = days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((d) => d !== day) : [...days, day])}
                  className={`h-ds-10 min-w-ds-10 px-ds-2 rounded-ds-full border ds-label ${on ? "bg-ds-interactive border-ds-interactive text-ds-text-inverse" : "border-ds-border text-ds-text-primary"}`}
                >
                  {addDays(MONDAY, day).toLocaleDateString(dateLocale(), { weekday: "short" })}
                </button>
              );
            })}
          </div>
          <div className="flex items-end gap-ds-3">
            <label className="flex-1 ds-label text-ds-text-secondary">{t("hours.from")}<Input type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="flex-1 ds-label text-ds-text-secondary">{t("hours.to")}<Input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <Button type="submit" disabled={publish.isPending || days.length === 0 || !start || end <= start}>{publish.isPending ? "…" : t("setup.hours")}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
