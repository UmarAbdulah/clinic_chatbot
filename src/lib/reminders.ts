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

const BATCH = 100;
const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 10 * 60_000;

/**
 * Sends due reminders. Each run first claims a batch (status 'sending') and commits, then sends and
 * records each reminder in its own small transaction — so one slow or failed send never rolls back the others.
 * A failed send goes back to 'pending' and is retried on later runs, up to 3 attempts, then 'failed'.
 * Skips (status 'skipped') reminders whose appointment is no longer active, whose contact opted out
 * or never consented, whose patient was deleted, or whose appointment already started.
 */
export async function sendDueReminders(
  now: Date,
  channelFor: (clinic: Clinic) => Channel,
  opts: { clinicId?: string; simulatorForceAll?: boolean } = {},
): Promise<{ sent: number; skipped: number }> {
  const force = !!opts.simulatorForceAll && !!opts.clinicId;
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);
  const claimed = await asService(async (tx) => {
    const rows = await tx`
      update reminders set status = 'sending', claimed_at = ${now}
      where id in (
        select r.id from reminders r join contacts c on c.id = (
          select p.contact_id from appointments a join patients p on p.id = a.patient_id where a.id = r.appointment_id)
        where (${opts.clinicId ?? null}::uuid is null or r.clinic_id = ${opts.clinicId ?? null}::uuid)
          -- The simulator's "run now" button only ever touches demo numbers.
          and (not ${force} or c.is_simulator)
          and ((r.status = 'pending' and (r.send_at <= ${now} or ${force}))
            or (r.status = 'sending' and r.claimed_at < ${staleBefore}))
        order by r.send_at
        limit ${BATCH}
        for update of r skip locked)
      returning id`;
    return rows.map((r) => r.id as string);
  });

  let sent = 0;
  let skipped = 0;
  for (const id of claimed) {
    try {
      const outcome = await asService(async (tx) => {
        const [r] = await tx`
          select r.id, r.appointment_id, a.status, a.starts_at, a.send_whatsapp, p.name as patient, p.deleted,
                 d.name as doctor, c.id as contact_id, c.phone, c.opted_out, c.wa_consent, a.clinic_id
          from reminders r
          join appointments a on a.id = r.appointment_id
          join patients p on p.id = a.patient_id
          join contacts c on c.id = p.contact_id
          join doctors d on d.id = a.doctor_id
          where r.id = ${id} and r.status = 'sending'`;
        if (!r) return "gone" as const;
        const active = r.status === "booked" || r.status === "confirmed";
        if (!active || !r.send_whatsapp || !r.wa_consent || r.opted_out || r.deleted || (!force && r.starts_at <= now)) {
          await tx`update reminders set status = 'skipped' where id = ${id}`;
          return active ? ("skipped" as const) : ("gone" as const);
        }
        const [clinic] = await tx<Clinic[]>`select * from clinics where id = ${r.clinic_id}`;
        const out = reminderMessage(r.appointment_id, r.patient, r.doctor, r.starts_at, clinic.timezone);
        await deliverFn(tx, clinic, r.contact_id, r.phone, out, channelFor(clinic));
        await tx`update reminders set status = 'sent' where id = ${id}`;
        return "sent" as const;
      });
      if (outcome === "sent") sent++;
      if (outcome === "skipped") skipped++;
    } catch {
      await asService((tx) => tx`update reminders set attempts = attempts + 1,
        status = case when attempts + 1 >= ${MAX_ATTEMPTS} then 'failed' else 'pending' end
        where id = ${id}`);
    }
  }
  return { sent, skipped };
}
