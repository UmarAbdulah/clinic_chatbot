/** Pure layout for the Calendar page: turns a day's records into what each doctor's track shows. */
import { freeStretches, type Span } from "./today-view";

type Booking = Span & { doctorId: string; status: string };
type Slot = { doctorId: string; from: number };

export function layoutDay<D extends { id: string; slotMinutes: number }, A extends Booking, S extends Slot>(
  day: string, doctors: D[], hours: (Span & { doctorId: string })[], appointments: A[], free: S[],
) {
  const tracks = doctors.map((doctor) => {
    const mine = appointments.filter((a) => a.doctorId === doctor.id).sort((a, b) => a.from - b.from);
    const slots = free.filter((s) => s.doctorId === doctor.id).sort((a, b) => a.from - b.from);
    return {
      doctor,
      hours: hours.filter((h) => h.doctorId === doctor.id),
      booked: mine.filter((a) => a.status !== "cancelled"),
      cancelled: mine.filter((a) => a.status === "cancelled"),
      windows: freeStretches(slots.map((s) => s.from), doctor.slotMinutes).map((w) => ({ ...w, slots: slots.filter((s) => s.from >= w.from && s.from < w.to) })),
    };
  });
  const sum = (spans: Span[]) => spans.reduce((n, s) => n + s.to - s.from, 0);
  const worked = sum(tracks.flatMap((t) => t.hours));
  return {
    day,
    tracks,
    filled: worked ? Math.min(100, Math.round((sum(tracks.flatMap((t) => t.booked)) / worked) * 100)) : 0,
    freeMinutes: sum(tracks.flatMap((t) => t.windows)),
  };
}

export type Part = "any" | "morning" | "afternoon";

/** The earliest free times on the days shown: what reception can offer a caller. */
export function firstFree<S extends Slot>(days: { day: string; tracks: { windows: { slots: S[] }[] }[] }[], part: Part, count: number) {
  return days
    .flatMap((d) => d.tracks.flatMap((t) => t.windows.flatMap((w) => w.slots.map((slot) => ({ day: d.day, doctorId: slot.doctorId, slot })))))
    .filter((f) => part === "any" || (part === "morning" ? f.slot.from < 720 : f.slot.from >= 720))
    .sort((a, b) => a.day.localeCompare(b.day) || a.slot.from - b.slot.from)
    .slice(0, count);
}
