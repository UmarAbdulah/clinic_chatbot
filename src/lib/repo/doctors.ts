import type { Tx } from "../db";
import type { HoursRow, Range } from "../slots";

export type Doctor = {
  id: string;
  clinic_id: string;
  name: string;
  specialty: string | null;
  slot_minutes: number;
  active: boolean;
  created_at: Date;
};

export async function listActiveDoctors(tx: Tx, clinicId: string): Promise<Doctor[]> {
  return tx<Doctor[]>`select * from doctors where clinic_id = ${clinicId} and active order by created_at, name`;
}

export async function getDoctor(tx: Tx, id: string): Promise<Doctor | null> {
  const [d] = await tx<Doctor[]>`select * from doctors where id = ${id}`;
  return d ?? null;
}

export async function getDoctorAvailabilityInput(
  tx: Tx,
  doctorId: string,
  now: Date,
): Promise<{ hours: HoursRow[]; timeOff: Range[]; booked: Date[]; slotMinutes: number }> {
  const [d] = await tx`select slot_minutes from doctors where id = ${doctorId}`;
  const since = new Date(now.getTime() - 24 * 3600_000);
  const hours = await tx`select weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end"
    from doctor_hours where doctor_id = ${doctorId}`;
  const off = await tx`select starts_at, ends_at from doctor_time_off where doctor_id = ${doctorId} and ends_at > ${since}`;
  const booked = await tx`select starts_at from appointments
    where doctor_id = ${doctorId} and status in ('booked', 'confirmed') and starts_at > ${since}`;
  return {
    hours: hours.map((h) => ({ weekday: h.weekday, start: h.start, end: h.end })),
    timeOff: off.map((o) => ({ start: o.starts_at, end: o.ends_at })),
    booked: booked.map((b) => b.starts_at),
    slotMinutes: d.slot_minutes,
  };
}

export type AvailabilityInput = Awaited<ReturnType<typeof getDoctorAvailabilityInput>>;

/**
 * The same thing for every doctor at a clinic, in four queries however many doctors there are.
 * For screens only: booking still reads one doctor afresh.
 */
export async function clinicAvailability(tx: Tx, clinicId: string, now: Date): Promise<Map<string, AvailabilityInput>> {
  const since = new Date(now.getTime() - 24 * 3600_000);
  const doctors = await tx`select id, slot_minutes from doctors where clinic_id = ${clinicId}`;
  const hours = await tx`select doctor_id, weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end"
    from doctor_hours where clinic_id = ${clinicId}`;
  const off = await tx`select doctor_id, starts_at, ends_at from doctor_time_off where clinic_id = ${clinicId} and ends_at > ${since}`;
  const booked = await tx`select doctor_id, starts_at from appointments
    where clinic_id = ${clinicId} and status in ('booked', 'confirmed') and starts_at > ${since}`;
  const all = new Map<string, AvailabilityInput>(doctors.map((d) => [d.id, { slotMinutes: d.slot_minutes, hours: [], timeOff: [], booked: [] }]));
  for (const h of hours) all.get(h.doctor_id)?.hours.push({ weekday: h.weekday, start: h.start, end: h.end });
  for (const o of off) all.get(o.doctor_id)?.timeOff.push({ start: o.starts_at, end: o.ends_at });
  for (const b of booked) all.get(b.doctor_id)?.booked.push(b.starts_at);
  return all;
}
