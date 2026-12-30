import { formatInTimeZone } from "date-fns-tz";
import { AutoRefresh } from "@/components/auto-refresh";
import { CalendarBoard } from "@/components/calendar/board";
import { requireClinicMember } from "@/lib/auth";
import { layoutDay } from "@/lib/dashboard/calendar-view";
import { appointmentsOn, freeTimes, hoursFrom, minuteOfDay } from "@/lib/dashboard/today";
import { dayRange } from "@/lib/dashboard/today-view";
import { asUser } from "@/lib/db";
import { clinicAvailability, listActiveDoctors } from "@/lib/repo/doctors";
import { addDaysToDate, localDate, weekdayOf } from "@/lib/time";

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
/** A calendar date as text; noon UTC keeps it the same date everywhere. */
const say = (date: string, format: string) => formatInTimeZone(new Date(`${date}T12:00:00Z`), "UTC", format);

export default async function CalendarPage({ params, searchParams }: PageProps<"/c/[slug]/calendar">) {
  const { slug } = await params;
  const q = await searchParams;
  const { user, clinic } = await requireClinicMember(slug);
  const now = new Date();
  const today = localDate(now, clinic.timezone);
  const date = isDate(q.date) ? q.date : today;
  const view = q.view === "day" ? "day" : "week";
  const monday = addDaysToDate(date, -((weekdayOf(date) + 6) % 7));
  const dates = view === "week" ? Array.from({ length: 7 }, (_, i) => addDaysToDate(monday, i)) : [date];

  const data = await asUser(user.id, async (tx) => {
    const active = await listActiveDoctors(tx, clinic.id);
    const all = active.map((d) => ({ id: d.id, name: d.name, slotMinutes: d.slot_minutes }));
    const filter = all.find((d) => d.id === q.doctor)?.id ?? "";
    const shown = all.filter((d) => !filter || d.id === filter);
    // Load once, then work each day out here: a week must not cost seven times a day.
    const availability = await clinicAvailability(tx, clinic.id, now);
    const byDay = await appointmentsOn(tx, clinic, dates);
    const doctors = active.filter((d) => !filter || d.id === filter);
    const days = dates.map((day) => ({ day, hours: hoursFrom(availability, day), appointments: byDay.get(day)!, free: freeTimes(availability, clinic, doctors, day, now), shown }));
    return { all, filter, days };
  });

  // A day off only earns a column if something is booked on it.
  const used = data.days.filter((d) => view === "day" || d.hours.length || d.appointments.length);
  const { start, end } = dayRange(used.flatMap((d) => d.hours), used.flatMap((d) => d.appointments));
  const step = view === "week" ? 7 : 1;

  return (
    <>
      <AutoRefresh seconds={30} />
      <CalendarBoard
        slug={slug}
        date={date}
        today={today}
        view={view}
        filter={data.filter}
        title={view === "week" ? `Week of ${say(monday, "d MMMM yyyy")}` : say(date, "EEEE, d MMMM yyyy")}
        prev={addDaysToDate(date, -step)}
        next={addDaysToDate(date, step)}
        start={start}
        end={end}
        now={minuteOfDay(now, clinic.timezone)}
        horizon={clinic.booking_horizon_days}
        allDoctors={data.all}
        days={used.map((d) => ({
          ...layoutDay(d.day, d.shown, d.hours, d.appointments, d.free),
          short: say(d.day, "EEE d"),
          long: say(d.day, "EEEE d MMMM"),
          isToday: d.day === today,
        }))}
      />
    </>
  );
}
