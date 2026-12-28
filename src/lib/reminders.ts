import { asService, type Tx } from "./db";
import type { Clinic } from "./repo/clinics";
import type { Channel } from "./channels/types";
import type { Outbound } from "./bot/types";
import { makeId } from "./bot/types";
import { formatSlotParts } from "./time";

/** Creates pending reminder rows for each clinic offset still in the future. */
export async function scheduleReminders(tx: Tx, appointmentId: string, now: Date): Promise<number> {
  const [a] = await tx`
    select a.clinic_id, a.starts_at, a.send_whatsapp, c.wa_consent, c.opted_out, cl.reminder_offsets_minutes
    from appointments a
    join patients p on p.id = a.patient_id
    join contacts c on c.id = p.contact_id
    join clinics cl on cl.id = a.clinic_id
    where a.id = ${appointmentId}`;
  if (!a || !a.send_whatsapp || !a.wa_consent || a.opted_out) return 0;
  let n = 0;
  for (const offset of a.reminder_offsets_minutes as number[]) {
    const sendAt = new Date(a.starts_at.getTime() - offset * 60_000);
    if (sendAt <= now) continue;
    const res = await tx`insert into reminders (clinic_id, appointment_id, offset_minutes, send_at)
      values (${a.clinic_id}, ${appointmentId}, ${offset}, ${sendAt}) on conflict do nothing`;
    n += res.count;
  }
  return n;
}

export function reminderMessage(appointmentId: string, patient: string, doctor: string, at: Date, tz: string): Outbound {
  const { day, time } = formatSlotParts(at, tz);
  return {
    kind: "template",
    purpose: "reminder",
    params: [patient, doctor, day, time],
    buttons: [
      { id: makeId({ type: "reminder", action: "confirm", id: appointmentId }), title: "Confirm" },
      { id: makeId({ type: "reminder", action: "cancel", id: appointmentId }), title: "Cancel" },
      { id: makeId({ type: "reminder", action: "resched", id: appointmentId }), title: "Reschedule" },
    ],
  };
}

export type Deliver = (tx: Tx, clinic: Clinic, contactId: string, phone: string, out: Outbound, channel: Channel) => Promise<void>;

/** Default delivery: just send. Task 11 swaps in delivery that also records the message. */
let deliverFn: Deliver = async (_tx, _clinic, _contactId, phone, out, channel) => {
  await channel.send(phone, out);
};
export function setReminderDeliver(fn: Deliver) {
  deliverFn = fn;
}

/**
 * Sends every due pending reminder. Rows are locked so two overlapping runs can't double-send.
 * Skips (status 'skipped') reminders whose appointment is no longer active, whose contact opted out
 * or never consented, whose patient was deleted, or whose appointment already started.
 */
export async function sendDueReminders(
  now: Date,
  channelFor: (clinic: Clinic) => Channel,
  opts: { clinicId?: string; simulatorForceAll?: boolean } = {},
): Promise<{ sent: number; skipped: number }> {
  return asService(async (tx) => {
    const force = !!opts.simulatorForceAll && !!opts.clinicId;
    const rows = await tx`
      select r.id, r.appointment_id, a.status, a.starts_at, a.send_whatsapp, p.name as patient, p.deleted,
             d.name as doctor, c.id as contact_id, c.phone, c.opted_out, c.wa_consent, a.clinic_id
      from reminders r
      join appointments a on a.id = r.appointment_id
      join patients p on p.id = a.patient_id
      join contacts c on c.id = p.contact_id
      join doctors d on d.id = a.doctor_id
      where r.status = 'pending'
        and a.status in ('booked', 'confirmed')
        and (${opts.clinicId ?? null}::uuid is null or r.clinic_id = ${opts.clinicId ?? null}::uuid)
        and (r.send_at <= ${now} or (${force} and c.is_simulator))
      order by r.send_at
      for update of r skip locked`;
    let sent = 0;
    let skipped = 0;
    const clinics = new Map<string, Clinic>();
    for (const r of rows) {
      const ok = r.send_whatsapp && r.wa_consent && !r.opted_out && !r.deleted && (force || r.starts_at > now);
      if (!ok) {
        await tx`update reminders set status = 'skipped' where id = ${r.id}`;
        skipped++;
        continue;
      }
      let clinic = clinics.get(r.clinic_id);
      if (!clinic) {
        [clinic] = await tx<Clinic[]>`select * from clinics where id = ${r.clinic_id}`;
        clinics.set(r.clinic_id, clinic);
      }
      try {
        const out = reminderMessage(r.appointment_id, r.patient, r.doctor, r.starts_at, clinic.timezone);
        await tx.savepoint((sp) => deliverFn(sp, clinic!, r.contact_id, r.phone, out, channelFor(clinic!)));
        await tx`update reminders set status = 'sent' where id = ${r.id}`;
        sent++;
      } catch {
        await tx`update reminders set status = 'failed' where id = ${r.id}`;
      }
    }
    return { sent, skipped };
  });
}
