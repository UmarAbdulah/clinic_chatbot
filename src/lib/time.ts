import { formatInTimeZone } from "date-fns-tz";
import { addDays, format, parseISO } from "date-fns";

/** "Tue 5 Jan, 2:30 pm" in the clinic's timezone. */
export function formatSlot(at: Date, tz: string): string {
  const { day, time } = formatSlotParts(at, tz);
  return `${day}, ${time}`;
}

export function formatSlotParts(at: Date, tz: string): { day: string; time: string } {
  return {
    day: formatInTimeZone(at, tz, "EEE d MMM"),
    time: formatInTimeZone(at, tz, "h:mm a").toLowerCase(),
  };
}

/** YYYY-MM-DD of an instant in the given timezone. */
export function localDate(at: Date, tz: string): string {
  return formatInTimeZone(at, tz, "yyyy-MM-dd");
}

/** Adds whole calendar days to a YYYY-MM-DD string. */
export function addDaysToDate(date: string, days: number): string {
  return format(addDays(parseISO(date), days), "yyyy-MM-dd");
}

/** 0 = Sunday … 6 = Saturday, for a calendar date string. */
export function weekdayOf(date: string): number {
  return parseISO(date).getDay();
}

/** "Today", "Tomorrow", or "Thu 7 Jan". */
export function formatDay(date: string, tz: string, now: Date): string {
  const today = localDate(now, tz);
  if (date === today) return "Today";
  if (date === addDaysToDate(today, 1)) return "Tomorrow";
  return format(parseISO(date), "EEE d MMM");
}
