import { randomUUID } from "node:crypto";
import { asService, type Tx } from "./db";
import { cancelAppointment, type PendingSend } from "./booking";

export type AuditAction = "view_patient" | "export_patient" | "delete_patient" | "update_settings" | "staff_booking";

export async function audit(tx: Tx, a: { clinicId: string; userId: string | null; action: AuditAction; target: string }): Promise<void> {
  await tx`insert into audit_log (clinic_id, user_id, action, target) values (${a.clinicId}, ${a.userId}, ${a.action}, ${a.target})`;
}

/** Clears message text older than each clinic's retention period. Row stays for usage counts. */
export async function purgeOldMessages(now: Date): Promise<number> {
  return asService(async (tx) => {
    const res = await tx`update messages m set body = null from clinics c
      where c.id = m.clinic_id and m.body is not null
        and m.created_at < ${now}::timestamptz - make_interval(days => c.message_retention_days)`;
    return res.count;
  });
}

/** Everything held about one patient (for a subject access request). */
export async function exportPatientData(tx: Tx, patientId: string) {
  const [patient] = await tx`select id, name, relation, created_at, contact_id, clinic_id from patients where id = ${patientId}`;
  if (!patient) throw new Error("Patient not found");
  const [contact] = await tx`select phone, display_name, wa_consent, wa_consent_source, wa_consent_at, opted_out, created_at
    from contacts where id = ${patient.contact_id}`;
  const appointments = await tx`select a.starts_at, a.status, a.source, d.name as doctor, a.created_at
    from appointments a join doctors d on d.id = a.doctor_id where a.patient_id = ${patientId} order by a.starts_at`;
  const messages = await tx`select direction, type, body, created_at from messages
    where contact_id = ${patient.contact_id} order by created_at`;
  const waitlist = await tx`select status, preferred_date, created_at from waitlist_entries where patient_id = ${patientId}`;
  return { patient, contact, appointments, messages, waitlist };
}

/**
 * Erases a patient's personal data. Appointment rows stay (anonymous counts); future ones are cancelled,
 * which offers the slots to the waitlist. If nobody else uses the phone number, the contact is erased too.
 * Returns waitlist offers to send after commit.
 */
export async function deletePatient(tx: Tx, patientId: string, actorUserId: string | null, now: Date): Promise<PendingSend[]> {
  const [p] = await tx`update patients set name = 'Deleted patient', deleted = true where id = ${patientId}
    returning clinic_id, contact_id`;
  if (!p) throw new Error("Patient not found");
  const pending: PendingSend[] = [];
  const future = await tx`select id from appointments where patient_id = ${patientId}
    and status in ('booked', 'confirmed') and starts_at > ${now}`;
  for (const a of future) pending.push(...(await cancelAppointment(tx, { appointmentId: a.id, by: "staff", now })).pending);
  await tx`update waitlist_entries set status = 'cancelled' where patient_id = ${patientId} and status = 'waiting'`;
  // Chat text and the bot's memory can contain the patient's name, so clear them even on a shared family phone.
  await tx`update messages set body = null where contact_id = ${p.contact_id}`;
  await tx`update conversations set state = '{"step":"idle"}'::jsonb where contact_id = ${p.contact_id}`;
  const [{ others }] = await tx`select count(*)::int as others from patients where contact_id = ${p.contact_id} and not deleted`;
  if (others === 0) {
    await tx`update contacts set phone = ${"deleted:" + randomUUID()}, display_name = null,
      opted_out = true, opted_out_at = ${now}, wa_consent = false where id = ${p.contact_id}`;
  }
  await audit(tx, { clinicId: p.clinic_id, userId: actorUserId, action: "delete_patient", target: patientId });
  // Offers must not go to the deleted patient's own number.
  return pending.filter((x) => x.contactId !== p.contact_id);
}
