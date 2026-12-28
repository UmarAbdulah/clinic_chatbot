import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { addDaysToDate, localDate, weekdayOf } from "./time";

export type HoursRow = { weekday: number; start: string; end: string }; // HH:mm, weekday 0 = Sunday
export type Range = { start: Date; end: Date };

export type SlotInput = {
  date: string; // YYYY-MM-DD in clinic time
  tz: string;
  hours: HoursRow[];
  timeOff: Range[];
  booked: Date[]; // start instants of active appointments
  slotMinutes: number;
  now: Date;
  horizonDays: number;
};

const BUFFER_MS = 15 * 60_000;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const pad = (n: number) => String(n).padStart(2, "0");

/** Free slot start instants (UTC) for one doctor on one local date, sorted. */
export function getFreeSlots(i: SlotInput): Date[] {
  const today = localDate(i.now, i.tz);
  if (i.date < today || i.date > addDaysToDate(today, i.horizonDays)) return [];

  const weekday = weekdayOf(i.date);
  const len = i.slotMinutes * 60_000;
  const earliest = i.now.getTime() + BUFFER_MS;
  const seen = new Set<number>();
  const out: Date[] = [];

  for (const row of i.hours.filter((h) => h.weekday === weekday)) {
    const end = toMinutes(row.end);
    for (let m = toMinutes(row.start); m + i.slotMinutes <= end; m += i.slotMinutes) {
      const wall = `${i.date}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`;
      const at = fromZonedTime(wall, i.tz);
      // Wall-clock times that don't exist (spring clock change) don't round-trip: skip them.
      if (formatInTimeZone(at, i.tz, "yyyy-MM-dd'T'HH:mm:ss") !== wall) continue;
      const s = at.getTime();
      if (seen.has(s) || s < earliest) continue;
      if (i.timeOff.some((r) => s < r.end.getTime() && s + len > r.start.getTime())) continue;
      if (i.booked.some((b) => s < b.getTime() + len && s + len > b.getTime())) continue;
      seen.add(s);
      out.push(at);
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

/** Upcoming local dates (from today) within the horizon that have at least one free slot. */
export function getDaysWithSlots(i: Omit<SlotInput, "date"> & { limit: number }): string[] {
  const today = localDate(i.now, i.tz);
  const days: string[] = [];
  for (let d = 0; d <= i.horizonDays && days.length < i.limit; d++) {
    const date = addDaysToDate(today, d);
    if (getFreeSlots({ ...i, date }).length > 0) days.push(date);
  }
  return days;
}
