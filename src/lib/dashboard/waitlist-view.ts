import { differenceInCalendarDays, parseISO } from "date-fns";
import { localDate } from "@/lib/time";

export type LaneState = "unsent" | "waiting" | "won" | "late" | "quiet";

/** Where one person stands in a race for a freed time. */
export function lane(offer: string, r: { sent: boolean; response: string | null }): { state: LaneState; label: string } {
  if (r.response === "yes") return { state: "won", label: "Said YES first" };
  if (r.response === "late") return { state: "late", label: "Replied too late" };
  if (!r.sent) return { state: "unsent", label: "Message not sent" };
  return offer === "open" ? { state: "waiting", label: "Waiting for reply" } : { state: "quiet", label: "No reply" };
}

export function waited(since: Date, tz: string, now: Date): string {
  const days = differenceInCalendarDays(parseISO(localDate(now, tz)), parseISO(localDate(since, tz)));
  return days <= 0 ? "Joined today" : `Waiting ${days} day${days === 1 ? "" : "s"}`;
}

export const preference = (doctor: string | null, specialty: string | null) => doctor ?? (specialty ? `Any ${specialty}` : "Any doctor");

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}
