"use server";

// Every export here can be called directly over the network: each one checks membership and validates input.
import "@/lib/wire";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClinicMember } from "@/lib/auth";
import { asUser, type Tx } from "@/lib/db";
import {
  bookAppointment, cancelAppointment, freeSlotsFor, rescheduleAppointment, setAppointmentStatus,
  type BookFailure, type PendingSend,
} from "@/lib/booking";
import { makeId, type Outbound } from "@/lib/bot/types";
import { deliverPending } from "@/lib/channels/deliver";
import { normalisePhone } from "@/lib/phone";
import { audit } from "@/lib/privacy";
import type { Clinic } from "@/lib/repo/clinics";
import { formatSlotParts } from "@/lib/time";

export type ActionResult = { ok: true; warning?: string } | { ok: false; error: string };

const id = z.uuid();
const instant = z.iso.datetime();

const bookingInput = z.object({
  phone: z.string().max(40),
  patientName: z.string().trim().min(1, "Enter the patient's name").max(80),
  relation: z.enum(["self", "parent", "child", "spouse", "other"]),
  doctorId: z.uuid("Choose a doctor"),
  startsAt: z.iso.datetime("Choose a time"),
  sendWhatsapp: z.boolean(),
});

const FAILURES: Record<BookFailure["reason"], string> = {
  slot_taken: "That time was just taken",
  not_available: "That time isn't available",
  past: "That time has already passed",
};

class Refused extends Error {}

/** Queues the confirmation for an appointment staff just made, if the patient may be messaged. */
async function confirmation(tx: Tx, clinic: Clinic, appointmentId: string): Promise<{ pending: PendingSend[]; warning?: string }> {
  const [a] = await tx`
    select a.starts_at, a.send_whatsapp, p.name as patient, d.name as doctor, c.id as contact_id, c.wa_consent, c.opted_out
    from appointments a join patients p on p.id = a.patient_id join contacts c on c.id = p.contact_id
    join doctors d on d.id = a.doctor_id where a.id = ${appointmentId}`;
  if (!a.send_whatsapp) return { pending: [] };
  if (a.opted_out) return { pending: [], warning: "Booked. This number has opted out of WhatsApp, so no messages will be sent." };
  if (!a.wa_consent) return { pending: [] };
  const { day, time } = formatSlotParts(a.starts_at, clinic.timezone);
  const out: Outbound = {
    kind: "template",
    purpose: "staff_booking_confirm",
    params: [a.patient, a.doctor, day, time],
    buttons: [
      { id: makeId({ type: "apptCancel", id: appointmentId }), title: "Cancel" },
      { id: makeId({ type: "apptResched", id: appointmentId }), title: "Reschedule" },
    ],
  };
  return { pending: [{ clinicId: clinic.id, contactId: a.contact_id, out }] };
}

export async function staffBook(slug: string, input: z.input<typeof bookingInput>): Promise<ActionResult> {
  const { user, clinic } = await requireClinicMember(slug);
  const parsed = bookingInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  const phone = normalisePhone(d.phone, clinic.country);
  if (!phone) return { ok: false, error: "Enter a valid phone number" };
  const now = new Date();

  let queued: { pending: PendingSend[]; warning?: string };
  try {
    queued = await asUser(user.id, async (tx) => {
      // In a live clinic a number typed by staff is a real one, even if it was once used for a demo.
      const demo = clinic.channel_mode === "simulator";
      const [contact] = await tx`insert into contacts (clinic_id, phone) values (${clinic.id}, ${phone})
        on conflict (clinic_id, phone) do update set is_simulator = contacts.is_simulator and ${demo}
        returning id`;
      if (d.sendWhatsapp) {
        await tx`update contacts set wa_consent = true, wa_consent_source = 'staff_ticked', wa_consent_at = ${now}
          where id = ${contact.id} and not wa_consent`;
      }
      let [patient] = await tx`select id from patients
        where contact_id = ${contact.id} and not deleted and lower(name) = lower(${d.patientName}) limit 1`;
      patient ??= (await tx`insert into patients (clinic_id, contact_id, name, relation)
        values (${clinic.id}, ${contact.id}, ${d.patientName}, ${d.relation}) returning id`)[0];
      const booked = await bookAppointment(tx, {
        clinicId: clinic.id, doctorId: d.doctorId, patientId: patient.id, startsAt: new Date(d.startsAt),
        source: "staff", sendWhatsapp: d.sendWhatsapp, now,
      });
      if (!booked.ok) throw new Refused(FAILURES[booked.reason]); // rolls back the new contact and patient
      await audit(tx, { clinicId: clinic.id, userId: user.id, action: "staff_booking", target: booked.appointmentId });
      return confirmation(tx, clinic, booked.appointmentId);
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  return finish(slug, queued.pending, queued.warning);
}

/** After commit: send what was queued and refresh the screen. */
async function finish(slug: string, pending: PendingSend[], warning?: string): Promise<ActionResult> {
  const { failed } = await deliverPending(pending);
  revalidatePath(`/c/${slug}`, "layout");
  if (failed) return { ok: true, warning: "Saved, but a WhatsApp message could not be sent. Please tell the patient yourself." };
  return warning ? { ok: true, warning } : { ok: true };
}

async function ownAppointment(tx: Tx, clinicId: string, appointmentId: string) {
  const [a] = await tx`select id from appointments where id = ${appointmentId} and clinic_id = ${clinicId}`;
  return !!a;
}

const NOT_FOUND: ActionResult = { ok: false, error: "Appointment not found" };

export async function markStatus(slug: string, appointmentId: string, status: "confirmed" | "completed" | "no_show"): Promise<ActionResult> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!id.safeParse(appointmentId).success || !["confirmed", "completed", "no_show"].includes(status)) return NOT_FOUND;
  const changed = await asUser(user.id, async (tx) =>
    (await ownAppointment(tx, clinic.id, appointmentId)) && setAppointmentStatus(tx, appointmentId, status));
  revalidatePath(`/c/${slug}`, "layout");
  return changed ? { ok: true } : NOT_FOUND;
}

export async function staffCancel(slug: string, appointmentId: string): Promise<ActionResult> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!id.safeParse(appointmentId).success) return NOT_FOUND;
  const result = await asUser(user.id, async (tx) =>
    (await ownAppointment(tx, clinic.id, appointmentId))
      ? cancelAppointment(tx, { appointmentId, by: "staff", now: new Date() })
      : { cancelled: false, pending: [] });
  if (!result.cancelled) return NOT_FOUND;
  return finish(slug, result.pending);
}

export async function staffReschedule(slug: string, appointmentId: string, doctorId: string, startsAt: string): Promise<ActionResult> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!id.safeParse(appointmentId).success || !id.safeParse(doctorId).success || !instant.safeParse(startsAt).success) {
    return { ok: false, error: "Choose a doctor and a time" };
  }
  const result = await asUser(user.id, async (tx) => {
    if (!(await ownAppointment(tx, clinic.id, appointmentId))) return { error: "Appointment not found" };
    const moved = await rescheduleAppointment(tx, {
      appointmentId, newDoctorId: doctorId, newStartsAt: new Date(startsAt), now: new Date(), by: "staff",
    });
    if (!moved.ok) return { error: FAILURES[moved.reason] };
    const confirm = await confirmation(tx, clinic, moved.appointmentId);
    return { pending: [...moved.pending, ...confirm.pending], warning: confirm.warning };
  });
  if ("error" in result) return { ok: false, error: result.error! };
  return finish(slug, result.pending, result.warning);
}

/** Bookable times for one doctor on one day, for the booking and reschedule dialogs. */
export async function freeTimes(slug: string, doctorId: string, date: string): Promise<{ at: string; label: string }[]> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!id.safeParse(doctorId).success || !z.iso.date().safeParse(date).success) return [];
  return asUser(user.id, async (tx) => {
    const [own] = await tx`select 1 from doctors where id = ${doctorId} and clinic_id = ${clinic.id} and active`;
    if (!own) return [];
    const slots = await freeSlotsFor(tx, clinic, { id: doctorId }, date, new Date());
    return slots.map((s) => ({ at: s.at.toISOString(), label: formatSlotParts(s.at, clinic.timezone).time }));
  });
}
