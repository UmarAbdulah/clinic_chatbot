export type Shift = { start: string; end: string }; // HH:mm
export type DayShift = Shift & { weekday: number }; // 0 = Sunday

const at = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export const minutes = (rows: Shift[]) => rows.reduce((n, r) => n + at(r.end) - at(r.start), 0);

export function length(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return !m ? `${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export const span = (rows: Shift[]) => rows.map((r) => `${r.start}–${r.end}`).join(", ");

/** The week with the chosen days replaced by the given shifts. */
export function setDays(week: DayShift[], days: number[], shifts: Shift[]): DayShift[] {
  return [
    ...week.filter((r) => !days.includes(r.weekday)),
    ...days.flatMap((weekday) => shifts.map((s) => ({ weekday, ...s }))),
  ];
}

export const isIn = (week: DayShift[], weekday: number, minute: number) =>
  week.some((r) => r.weekday === weekday && at(r.start) <= minute && minute < at(r.end));

/** "09:00" → "9", "13:30" → "13:30": short enough for a narrow window. */
export const short = (hhmm: string) => (hhmm.endsWith(":00") ? String(Number(hhmm.slice(0, 2))) : hhmm);

export type Phase = "morning" | "day" | "evening" | "night";

/** The sky at a minute of the day. `across` is how far the sun or moon has travelled, 0 to 1. */
export function sky(minute: number): { phase: Phase; body: "sun" | "moon"; across: number } {
  const DAWN = 6 * 60;
  const DUSK = 20 * 60;
  const up = minute >= DAWN && minute < DUSK;
  const across = up ? (minute - DAWN) / (DUSK - DAWN) : ((minute - DUSK + 1440) % 1440) / (1440 - DUSK + DAWN);
  const phase = !up ? "night" : minute < 11 * 60 ? "morning" : minute < 17 * 60 ? "day" : "evening";
  return { phase, body: up ? "sun" : "moon", across };
}
