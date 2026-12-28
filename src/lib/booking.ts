import type { Tx } from "./db";
import type { Clinic } from "./repo/clinics";
import { getClinic } from "./repo/clinics";
import { getDoctorAvailabilityInput, listActiveDoctors } from "./repo/doctors";
import { getDaysWithSlots, getFreeSlots } from "./slots";
import { localDate } from "./time";

export type DoctorChoice = { id: string } | { any: true; specialty?: string };
export type FreeSlot = { doctorId: string; at: Date };
export type FreedSlot = { clinicId: string; doctorId: string; startsAt: Date };
/** A message to send after the transaction commits (filled by waitlist offers). */
export type PendingSend = { clinicId: string; contactId: string; out: unknown; offerId?: string };
export type Source = "whatsapp" | "staff" | "waitlist" | "simulator";

// ── Hooks: reminders and waitlist plug in here without circular imports ──
type Hooks = {
  onBooked: ((tx: Tx, appointmentId: string, now: Date) => Promise<void>)[];
  onSlotFreed: ((tx: Tx, slot: FreedSlot, now: Date) => Promise<PendingSend[]>)[];
};
const hooks: Hooks = { onBooked: [], onSlotFreed: [] };

export function registerBookingHooks(h: {
  onBooked?: Hooks["onBooked"][number];
  onSlotFreed?: Hooks["onSlotFreed"][number];
}) {
  if (h.onBooked) hooks.onBooked.push(h.onBooked);
  if (h.onSlotFreed) hooks.onSlotFreed.push(h.onSlotFreed);
}
// Reminders and the waitlist register their hooks in ./wire. Load it on first use so no caller can forget it.
let wiring: Promise<unknown> | null = null;
async function ensureWired() {
  wiring ??= import("./wire");
  await wiring;
}

export function clearBookingHooks() {
  hooks.onBooked = [];
  hooks.onSlotFreed = [];
}

// ── Availability ──
async function doctorsFor(tx: Tx, clinicId: string, choice: DoctorChoice) {
  if ("id" in choice) return [{ id: choice.id }];
  const all = await listActiveDoctors(tx, clinicId);
  return choice.specialty ? all.filter((d) => d.specialty === choice.specialty) : all;
}

/** Free slots on a local date. For "any doctor", one entry per instant (earliest-created doctor wins). */
export async function freeSlotsFor(tx: Tx, clinic: Clinic, choice: DoctorChoice, date: string, now: Date): Promise<FreeSlot[]> {
  const byInstant = new Map<number, FreeSlot>();
  for (const d of await doctorsFor(tx, clinic.id, choice)) {
    const a = await getDoctorAvailabilityInput(tx, d.id, now);
    for (const at of getFreeSlots({ ...a, date, tz: clinic.timezone, now, horizonDays: clinic.booking_horizon_days })) {
      if (!byInstant.has(at.getTime())) byInstant.set(at.getTime(), { doctorId: d.id, at });
    }
  }
  return [...byInstant.values()].sort((x, y) => x.at.getTime() - y.at.getTime());
}

/** Upcoming local dates with at least one free slot for the choice. */
export async function daysWithSlotsFor(tx: Tx, clinic: Clinic, choice: DoctorChoice, now: Date, limit: number): Promise<string[]> {
  const days = new Set<string>();
  for (const d of await doctorsFor(tx, clinic.id, choice)) {
    const a = await getDoctorAvailabilityInput(tx, d.id, now);
    for (const day of getDaysWithSlots({ ...a, tz: clinic.timezone, now, horizonDays: clinic.booking_horizon_days, limit })) days.add(day);
  }
  return [...days].sort().slice(0, limit);
}

// ── Booking ──
export type BookFailure = { ok: false; reason: "slot_taken" | "not_available" | "past" };
export type BookResult = { ok: true; appointmentId: string } | BookFailure;

export async function bookAppointment(
  tx: Tx,
  a: { clinicId: string; doctorId: string; patientId: string; startsAt: Date; source: Source; sendWhatsapp: boolean; now: Date },
): Promise<BookResult> {
  await ensureWired();
  const clinic = await getClinic(tx, a.clinicId);
  // Doctor and patient must belong to this clinic (and the patient must not be deleted).
  const [own] = await tx`select
    exists (select 1 from doctors where id = ${a.doctorId} and clinic_id = ${a.clinicId} and active) as doctor_ok,
    exists (select 1 from patients where id = ${a.patientId} and clinic_id = ${a.clinicId} and not deleted) as patient_ok`;
  if (!own.doctor_ok || !own.patient_ok) return { ok: false, reason: "not_available" };
  const avail = await getDoctorAvailabilityInput(tx, a.doctorId, a.now);
  // Check the slot exists on the grid, ignoring other bookings; those are caught below.
  const grid = getFreeSlots({
    ...avail, booked: [], date: localDate(a.startsAt, clinic.timezone), tz: clinic.timezone,
    now: a.now, horizonDays: clinic.booking_horizon_days,
  });
  if (!grid.some((g) => g.getTime() === a.startsAt.getTime())) {
    // Slots within 15 minutes of now are no longer bookable either.
    const past = a.startsAt.getTime() < a.now.getTime() + 15 * 60_000;
    return { ok: false, reason: past ? "past" : "not_available" };
  }

  const len = avail.slotMinutes * 60_000;
  if (avail.booked.some((b) => a.startsAt.getTime() < b.getTime() + len && a.startsAt.getTime() + len > b.getTime())) {
    return { ok: false, reason: "slot_taken" };
  }
  const endsAt = new Date(a.startsAt.getTime() + len);
  try {
    const [row] = await tx.savepoint((sp) => sp`
      insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp)
      values (${a.clinicId}, ${a.doctorId}, ${a.patientId}, ${a.startsAt}, ${endsAt}, ${a.source}, ${a.sendWhatsapp})
      returning id`);
    for (const h of hooks.onBooked) await h(tx, row.id, a.now);
    return { ok: true, appointmentId: row.id };
  } catch (e) {
    if ((e as { code?: string })?.code === "23505") return { ok: false, reason: "slot_taken" };
    throw e;
  }
}

export async function cancelAppointment(
  tx: Tx,
  a: { appointmentId: string; by: "patient" | "staff"; now: Date },
): Promise<{ cancelled: boolean; pending: PendingSend[] }> {
  await ensureWired();
  const [row] = await tx`update appointments set status = 'cancelled', cancelled_at = ${a.now}, cancelled_by = ${a.by}
    where id = ${a.appointmentId} and status in ('booked', 'confirmed')
    returning clinic_id, doctor_id, starts_at`;
  if (!row) return { cancelled: false, pending: [] };
  await tx`update reminders set status = 'skipped' where appointment_id = ${a.appointmentId} and status = 'pending'`;
  const pending: PendingSend[] = [];
  const slot: FreedSlot = { clinicId: row.clinic_id, doctorId: row.doctor_id, startsAt: row.starts_at };
  for (const h of hooks.onSlotFreed) pending.push(...(await h(tx, slot, a.now)));
  return { cancelled: true, pending };
}

export async function rescheduleAppointment(
  tx: Tx,
  a: { appointmentId: string; newDoctorId: string; newStartsAt: Date; now: Date; by?: "patient" | "staff" },
): Promise<{ ok: true; appointmentId: string; pending: PendingSend[] } | BookFailure> {
  const [old] = await tx`select clinic_id, patient_id, source, send_whatsapp, status from appointments where id = ${a.appointmentId}`;
  if (!old || !["booked", "confirmed"].includes(old.status)) return { ok: false, reason: "not_available" };
  const booked = await bookAppointment(tx, {
    clinicId: old.clinic_id, doctorId: a.newDoctorId, patientId: old.patient_id, startsAt: a.newStartsAt,
    source: old.source, sendWhatsapp: old.send_whatsapp, now: a.now,
  });
  if (!booked.ok) return booked;
  const { pending } = await cancelAppointment(tx, { appointmentId: a.appointmentId, by: a.by ?? "patient", now: a.now });
  return { ok: true, appointmentId: booked.appointmentId, pending };
}

export async function setAppointmentStatus(tx: Tx, id: string, status: "confirmed" | "completed" | "no_show") {
  const from = status === "confirmed" ? ["booked", "confirmed"] : ["booked", "confirmed", "completed", "no_show"];
  const res = await tx`update appointments set status = ${status} where id = ${id} and status in ${tx(from)}`;
  return res.count > 0;
}
