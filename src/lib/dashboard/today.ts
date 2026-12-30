/** Read-only queries for the Today page. Run through asUser so row level security applies. */
import { formatInTimeZone } from "date-fns-tz";
import type { Inbound } from "../bot/types";
import type { Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import { clinicAvailability, listActiveDoctors, type AvailabilityInput, type Doctor } from "../repo/doctors";
import { getFreeSlots } from "../slots";
import { addDaysToDate, formatDay, formatSlotParts, localDate, weekdayOf } from "../time";
import { doctorStatus, preview, type DoctorStatus } from "./today-view";

export type Status = "booked" | "confirmed" | "completed" | "cancelled" | "no_show";
export type Appointment = {
  id: string; at: string; time: string; status: Status; source: "whatsapp" | "staff" | "waitlist" | "simulator";
  doctorId: string; doctor: string; specialty: string | null; patientId: string; patient: string; phone: string; reminder: string | null;
  from: number; to: number; // minutes of the day in the clinic's time zone
  offered: number; // waitlist patients currently being offered this cancelled time
};
export type FreeTime = { doctorId: string; at: string; time: string; from: number };

const time = (at: Date, tz: string) => formatSlotParts(at, tz).time;
export const minuteOfDay = (at: Date, tz: string) => Number(formatInTimeZone(at, tz, "H")) * 60 + Number(formatInTimeZone(at, tz, "m"));

export async function dayAppointments(tx: Tx, clinic: Clinic, date: string): Promise<Appointment[]> {
  return (await appointmentsOn(tx, clinic, [date])).get(date)!;
}

/** Appointments on each of these local dates, from one query. */
export async function appointmentsOn(tx: Tx, clinic: Clinic, dates: string[]): Promise<Map<string, Appointment[]>> {
  const rows = await tx`
    select to_char(a.starts_at at time zone ${clinic.timezone}, 'YYYY-MM-DD') as day, a.id, a.starts_at, a.ends_at, a.status, a.source, a.doctor_id, d.name as doctor, d.specialty, p.id as patient_id, p.name as patient,
      case when c.phone like 'deleted:%' then '' else c.phone end as phone,
      (select r.status from reminders r where r.appointment_id = a.id order by (r.status = 'sent') desc, r.send_at limit 1) as reminder,
      case when a.status = 'cancelled' then (select count(*)::int from slot_offers o join slot_offer_recipients sr on sr.offer_id = o.id
        where o.doctor_id = a.doctor_id and o.starts_at = a.starts_at and o.status = 'open' and sr.sent_at is not null) else 0 end as offered
    from appointments a
    join doctors d on d.id = a.doctor_id
    join patients p on p.id = a.patient_id
    join contacts c on c.id = p.contact_id
    where a.clinic_id = ${clinic.id} and to_char(a.starts_at at time zone ${clinic.timezone}, 'YYYY-MM-DD') in ${tx(dates)}
    order by a.starts_at, d.name`;
  const byDay = new Map<string, Appointment[]>(dates.map((d) => [d, []]));
  for (const r of rows) byDay.get(r.day)!.push({
    id: r.id, at: r.starts_at.toISOString(), time: time(r.starts_at, clinic.timezone), status: r.status, source: r.source,
    doctorId: r.doctor_id, doctor: r.doctor, specialty: r.specialty, patientId: r.patient_id, patient: r.patient, phone: r.phone, reminder: r.reminder, offered: r.offered,
    from: minuteOfDay(r.starts_at, clinic.timezone),
    to: minuteOfDay(r.starts_at, clinic.timezone) + Math.round((r.ends_at.getTime() - r.starts_at.getTime()) / 60_000),
  });
  return byDay;
}

export type FailedReminder = { id: string; patient: string; phone: string; when: string };

/** Upcoming appointments whose reminder failed and never got through, so someone has to phone. */
export async function failedReminders(tx: Tx, clinic: Clinic, now: Date): Promise<FailedReminder[]> {
  const rows = await tx`
    select a.id, a.starts_at, p.name as patient, case when c.phone like 'deleted:%' then '' else c.phone end as phone
    from appointments a
    join patients p on p.id = a.patient_id
    join contacts c on c.id = p.contact_id
    where a.clinic_id = ${clinic.id} and a.status in ('booked', 'confirmed') and a.starts_at > ${now}
      and exists (select 1 from reminders r where r.appointment_id = a.id and r.status = 'failed')
      and not exists (select 1 from reminders r where r.appointment_id = a.id and r.status = 'sent')
    order by a.starts_at`;
  return rows.map((r) => {
    const at = formatSlotParts(r.starts_at, clinic.timezone);
    return { id: r.id, patient: r.patient, phone: r.phone, when: `${formatDay(formatInTimeZone(r.starts_at, clinic.timezone, "yyyy-MM-dd"), clinic.timezone, now)} at ${at.time}` };
  });
}

export type ClinicAvailability = Map<string, AvailabilityInput>;

/** Free times on a date for these doctors, worked out without asking the database again. */
export function freeTimes(all: ClinicAvailability, clinic: Clinic, doctors: Doctor[], date: string, now: Date): FreeTime[] {
  return doctors.flatMap((d) => {
    const input = all.get(d.id);
    if (!input) return [];
    return getFreeSlots({ ...input, date, tz: clinic.timezone, now, horizonDays: clinic.booking_horizon_days })
      .map((at) => ({ doctorId: d.id, at: at.toISOString(), time: time(at, clinic.timezone), from: minuteOfDay(at, clinic.timezone) }));
  });
}

export async function freeOn(tx: Tx, clinic: Clinic, doctors: Doctor[], date: string, now: Date): Promise<FreeTime[]> {
  return freeTimes(await clinicAvailability(tx, clinic.id, now), clinic, doctors, date, now);
}

/** Every doctor's working hours on that weekday, in minutes of the day. */
export function hoursFrom(all: ClinicAvailability, date: string) {
  const weekday = weekdayOf(date);
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  return [...all].flatMap(([doctorId, i]) => i.hours.filter((h) => h.weekday === weekday).map((h) => ({ doctorId, from: minutes(h.start), to: minutes(h.end) })));
}

export type Availability = {
  id: string; name: string; specialty: string | null; hours: string; status: DoctorStatus; startsAt: string | null;
  next: { at: string; date: string; label: string } | null;
};

export async function availability(tx: Tx, clinic: Clinic, now: Date, loaded?: ClinicAvailability): Promise<Availability[]> {
  const all = loaded ?? (await clinicAvailability(tx, clinic.id, now));
  const today = localDate(now, clinic.timezone);
  const clock = formatInTimeZone(now, clinic.timezone, "HH:mm");
  const hours = await tx<{ doctor_id: string; start: string; end: string }[]>`
    select doctor_id, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end"
    from doctor_hours where clinic_id = ${clinic.id} and weekday = ${weekdayOf(today)} order by start_time`;
  const off = await tx`select doctor_id from doctor_time_off where clinic_id = ${clinic.id} and starts_at <= ${now} and ends_at > ${now}`;

  const result: Availability[] = [];
  for (const d of await listActiveDoctors(tx, clinic.id)) {
    const mine = hours.filter((h) => h.doctor_id === d.id);
    let next: Availability["next"] = null;
    let freeToday = 0;
    for (let i = 0; i <= clinic.booking_horizon_days && !next; i++) {
      const date = addDaysToDate(today, i);
      const slots = freeTimes(all, clinic, [d], date, now);
      if (i === 0) freeToday = slots.length;
      if (slots.length) {
        const parts = formatSlotParts(new Date(slots[0].at), clinic.timezone);
        next = { at: slots[0].at, date, label: i === 0 ? `${parts.time} today` : `${parts.day}, ${parts.time}` };
      }
    }
    const status = doctorStatus({ hours: mine, timeOffNow: off.some((o) => o.doctor_id === d.id), clock, freeToday });
    result.push({
      id: d.id, name: d.name, specialty: d.specialty, status, next,
      hours: mine.map((h) => `${h.start}–${h.end}`).join(", "),
      startsAt: mine.find((h) => h.start > clock)?.start ?? null,
    });
  }
  return result;
}

export type Waiting = { contactId: string; name: string; preview: string; ago: string };

function ago(from: Date, now: Date) {
  const minutes = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export async function waitingConversations(tx: Tx, clinic: Clinic, now: Date): Promise<Waiting[]> {
  const rows = await tx`
    select c.id, c.phone,
      coalesce((select string_agg(p.name, ', ' order by p.created_at) from patients p where p.contact_id = c.id and not p.deleted), c.display_name) as name,
      m.body, m.created_at
    from conversations v
    join contacts c on c.id = v.contact_id
    join lateral (select body, created_at from messages where contact_id = c.id and direction = 'in' order by created_at desc limit 1) m on true
    where v.clinic_id = ${clinic.id} and v.needs_staff and c.phone not like 'deleted:%'
    order by m.created_at`;
  // Longest wait first.
  return rows.map((r) => ({ contactId: r.id, name: r.name ?? r.phone, preview: preview(r.body as Inbound | null), ago: ago(r.created_at, now) }));
}

export type ActivityKind = "booked" | "confirmed" | "reminder" | "waitlist" | "cancelled" | "offer";
export type Activity = { id: string; kind: ActivityKind; text: string; time: string; test: boolean };

/** What the assistant did today, read from the records it leaves behind. Desk work is not included. */
export async function automationActivity(tx: Tx, clinic: Clinic, now: Date): Promise<Activity[]> {
  const today = localDate(now, clinic.timezone);
  const rows = await tx<{ id: string; kind: ActivityKind; name: string; at: Date; test: boolean }[]>`
    select * from (
      select 'b' || a.id as id, 'booked' as kind, p.name, a.created_at as at, c.is_simulator as test
        from appointments a join patients p on p.id = a.patient_id join contacts c on c.id = p.contact_id
        where a.clinic_id = ${clinic.id} and a.source <> 'staff'
      union all
      select 'x' || a.id, 'cancelled', p.name, a.cancelled_at, c.is_simulator
        from appointments a join patients p on p.id = a.patient_id join contacts c on c.id = p.contact_id
        where a.clinic_id = ${clinic.id} and a.cancelled_by = 'patient'
      union all
      select 'w' || w.id, 'waitlist', p.name, w.created_at, c.is_simulator
        from waitlist_entries w join patients p on p.id = w.patient_id join contacts c on c.id = p.contact_id
        where w.clinic_id = ${clinic.id}
      union all
      select 'o' || r.id, 'offer', p.name, r.sent_at, c.is_simulator
        from slot_offer_recipients r join waitlist_entries w on w.id = r.waitlist_entry_id
        join patients p on p.id = w.patient_id join contacts c on c.id = r.contact_id
        where r.clinic_id = ${clinic.id}
      union all
      select 'm' || m.id, case when m.direction = 'out' then 'reminder' else 'confirmed' end,
          coalesce((select p.name from patients p where p.contact_id = c.id and not p.deleted order by p.created_at limit 1), c.display_name, 'A patient'),
          m.created_at, c.is_simulator
        from messages m join contacts c on c.id = m.contact_id
        where m.clinic_id = ${clinic.id} and (
          (m.direction = 'out' and m.body->>'purpose' = 'reminder' and m.status is distinct from 'failed')
          or (m.direction = 'in' and m.body->>'id' like 'rem:confirm:%'))
    ) e
    where e.at is not null and (e.at at time zone ${clinic.timezone})::date = ${today}::date
    order by e.at desc limit 8`;
  const TEXT: Record<ActivityKind, (n: string) => string> = {
    booked: (n) => `${n} booked on WhatsApp`,
    confirmed: (n) => `${n} confirmed from a reminder`,
    reminder: (n) => `Reminder sent to ${n}`,
    waitlist: (n) => `${n} joined the waitlist`,
    cancelled: (n) => `${n} cancelled an appointment`,
    offer: (n) => `Earlier time offered to ${n}`,
  };
  return rows.map((r) => ({ id: r.id, kind: r.kind, text: TEXT[r.kind](r.name), time: time(r.at, clinic.timezone), test: r.test }));
}

/** Each doctor's working hours on one date, as minutes of the day. */
export async function hoursOn(tx: Tx, clinic: Clinic, date: string) {
  return tx<{ doctorId: string; from: number; to: number }[]>`
    select doctor_id as "doctorId", (extract(hour from start_time) * 60 + extract(minute from start_time))::int as "from",
      (extract(hour from end_time) * 60 + extract(minute from end_time))::int as "to"
    from doctor_hours where clinic_id = ${clinic.id} and weekday = ${weekdayOf(date)}`;
}
