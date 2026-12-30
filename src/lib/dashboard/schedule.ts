import type { Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import { clinicAvailability, listActiveDoctors } from "../repo/doctors";
import { freeTimes, type ClinicAvailability } from "./today";
import { localDate } from "../time";

export type ScheduleRow = {
  id: string;
  starts_at: Date;
  status: "booked" | "confirmed" | "cancelled" | "completed" | "no_show";
  doctor_id: string;
  doctor: string;
  patient_id: string;
  patient: string;
  phone: string;
};

/** A clinic's appointments on one local date, excluding cancelled ones. */
export async function daySchedule(tx: Tx, clinic: Clinic, date: string): Promise<ScheduleRow[]> {
  return tx<ScheduleRow[]>`
    select a.id, a.starts_at, a.status, a.doctor_id, d.name as doctor, p.id as patient_id, p.name as patient,
      case when c.phone like 'deleted:%' then '' else c.phone end as phone
    from appointments a
    join doctors d on d.id = a.doctor_id
    join patients p on p.id = a.patient_id
    join contacts c on c.id = p.contact_id
    where a.clinic_id = ${clinic.id} and a.status <> 'cancelled'
      and (a.starts_at at time zone ${clinic.timezone})::date = ${date}::date
    order by a.starts_at, d.name`;
}

export async function todayStats(tx: Tx, clinic: Clinic, now: Date, loaded?: ClinicAvailability) {
  const today = localDate(now, clinic.timezone);
  const rows = await daySchedule(tx, clinic, today);
  const confirmed = rows.filter((r) => r.status === "confirmed" || r.status === "completed").length;
  let openSlots = 0;
  const all = loaded ?? (await clinicAvailability(tx, clinic.id, now));
  openSlots += freeTimes(all, clinic, await listActiveDoctors(tx, clinic.id), today, now).length;
  const [w] = await tx`select count(*)::int as n from waitlist_entries where clinic_id = ${clinic.id} and status = 'waiting'`;
  return {
    patients: new Set(rows.map((r) => r.patient_id)).size,
    confirmedPct: rows.length ? Math.round((confirmed / rows.length) * 100) : 0,
    openSlots,
    waitlist: w.n as number,
  };
}
