/** Pure helpers for the Today page: no database, so they can be tested on their own. */
import { parseId, type Inbound } from "../bot/types";

export const greeting = (hour: number) => (hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");

const ROLES = ["owner", "staff", "admin", "info", "reception", "office", "clinic", "hello", "frontdesk", "desk", "contact", "team"];

/** Accounts have no name field, so only use one the email clearly contains. */
export function firstName(email: string): string | null {
  const first = email.split("@")[0].split(/[._+-]/)[0].replace(/\d+$/, "").toLowerCase();
  if (first.length < 3 || ROLES.includes(first)) return null;
  return first[0].toUpperCase() + first.slice(1);
}

export type Slot = { doctorId: string; at: string };
export type TimelineItem<A, S> = { kind: "appointment"; appointment: A } | { kind: "open"; slots: S[] };

/** Bookings in time order, with the free times between them gathered into openings. */
export function buildTimeline<A extends { at: string }, S extends Slot>(appointments: A[], free: S[]): TimelineItem<A, S>[] {
  const times = new Map<string, S>();
  for (const s of free) if (!times.has(s.at)) times.set(s.at, s);
  const events = [
    ...appointments.map((appointment) => ({ at: appointment.at, order: 0, appointment, slot: null })),
    ...[...times.values()].map((slot) => ({ at: slot.at, order: 1, appointment: null, slot })),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.order - b.order);

  const items: TimelineItem<A, S>[] = [];
  for (const e of events) {
    const last = items.at(-1);
    if (e.appointment) items.push({ kind: "appointment", appointment: e.appointment });
    else if (last?.kind === "open") last.slots.push(e.slot!);
    else items.push({ kind: "open", slots: [e.slot!] });
  }
  return items;
}

export type DoctorStatus = "available" | "later" | "full" | "finished" | "time-off" | "off";

/** `clock` and the hours are HH:mm in the clinic's time zone. */
export function doctorStatus(d: { hours: { start: string; end: string }[]; timeOffNow: boolean; clock: string; freeToday: number }): DoctorStatus {
  if (d.timeOffNow) return "time-off";
  if (!d.hours.length) return "off";
  if (d.hours.every((h) => d.clock >= h.end)) return "finished";
  if (!d.freeToday) return "full";
  return d.hours.some((h) => d.clock >= h.start && d.clock < h.end) ? "available" : "later";
}

export function preview(body: Inbound | null): string {
  if (!body) return "Message removed";
  if (body.kind === "text") return body.text;
  const id = parseId(body.id);
  return id.type === "menu" && id.item === "staff" ? "Asked to talk to reception" : "Tapped a button";
}

export type Span = { from: number; to: number };

/** Minutes of the day the timeline covers: whole hours around working hours and bookings, 9 to 5 if neither. */
export function dayRange(hours: Span[], bookings: Span[]) {
  const all = [...hours, ...bookings];
  if (!all.length) return { start: 9 * 60, end: 17 * 60 };
  return {
    start: Math.floor(Math.min(...all.map((s) => s.from)) / 60) * 60,
    end: Math.ceil(Math.max(...all.map((s) => s.to)) / 60) * 60,
  };
}

export function freeStretches(starts: number[], length: number): Span[] {
  const out: Span[] = [];
  for (const from of [...starts].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && from <= last.to) last.to = from + length;
    else out.push({ from, to: from + length });
  }
  return out;
}

/** Which of two label lines each name goes on, given their centres in order. null: no room, leave it out. */
export function labelRows(centres: number[], width: number): (0 | 1 | null)[] {
  const taken = [-Infinity, -Infinity];
  return centres.map((x) => {
    const row = taken.findIndex((end) => x - width / 2 >= end);
    if (row < 0) return null;
    taken[row] = x + width / 2;
    return row as 0 | 1;
  });
}

/** Today's loose ends: who to phone, which past times are unmarked, and who is due next. */
export function followUps<A extends Span & { status: string }>(today: A[], now: number) {
  const inOrder = [...today].sort((a, b) => a.from - b.from);
  const waiting = inOrder.filter((a) => a.status === "booked" || a.status === "confirmed");
  return {
    unconfirmed: waiting.filter((a) => a.status === "booked" && a.from >= now),
    unmarked: waiting.filter((a) => a.to <= now),
    next: waiting.find((a) => a.from >= now) ?? null,
  };
}
