import { asService, type Tx } from "./db";
import { bookAppointment, type FreedSlot, type PendingSend } from "./booking";
import type { Outbound } from "./bot/types";
import { makeId } from "./bot/types";
import { formatSlotParts, localDate } from "./time";

export async function joinWaitlist(
  tx: Tx,
  e: { clinicId: string; patientId: string; doctorId: string | null; preferredDate: string | null; specialty?: string | null },
): Promise<string> {
  const specialty = e.doctorId ? null : (e.specialty ?? null);
  const [existing] = await tx`select id from waitlist_entries
    where patient_id = ${e.patientId} and status = 'waiting'
      and doctor_id is not distinct from ${e.doctorId}::uuid and preferred_date is not distinct from ${e.preferredDate}::date
      and specialty is not distinct from ${specialty}::text`;
  if (existing) return existing.id;
  const [row] = await tx`insert into waitlist_entries (clinic_id, patient_id, doctor_id, preferred_date, specialty)
    values (${e.clinicId}, ${e.patientId}, ${e.doctorId}, ${e.preferredDate}, ${specialty}) returning id`;
  return row.id;
}

export function offerMessage(offerId: string, doctor: string, at: Date, tz: string): Outbound {
  const { day, time } = formatSlotParts(at, tz);
  return {
    kind: "template",
    purpose: "waitlist_offer",
    params: [doctor, day, time],
    buttons: [{ id: makeId({ type: "offerYes", offerId }), title: "YES, book it" }],
  };
}

/** Creates an offer for a freed slot and picks who receives it. Null when too late or nobody matches. */
export async function createOfferForSlot(
  tx: Tx, slot: FreedSlot, now: Date,
): Promise<{ offerId: string; recipients: { contactId: string; waitlistEntryId: string }[] } | null> {
  const [clinic] = await tx`select timezone, waitlist_offer_cutoff_minutes, waitlist_max_recipients from clinics where id = ${slot.clinicId}`;
  if (slot.startsAt.getTime() - now.getTime() <= clinic.waitlist_offer_cutoff_minutes * 60_000) return null;
  const date = localDate(slot.startsAt, clinic.timezone);
  // Oldest waiting entry per contact; consented, not opted out, patient not deleted.
  const matches = await tx`
    select * from (
      select distinct on (c.id) w.id as entry_id, c.id as contact_id, w.created_at
      from waitlist_entries w
      join patients p on p.id = w.patient_id
      join contacts c on c.id = p.contact_id
      join doctors d on d.id = ${slot.doctorId}
      where w.clinic_id = ${slot.clinicId} and w.status = 'waiting'
        and (w.doctor_id = ${slot.doctorId} or (w.doctor_id is null and (w.specialty is null or w.specialty = d.specialty)))
        and (w.preferred_date is null or w.preferred_date = ${date}::date)
        and not p.deleted and c.wa_consent and not c.opted_out
      order by c.id, w.created_at, w.id
    ) m order by created_at, entry_id
    limit ${clinic.waitlist_max_recipients}`;
  if (matches.length === 0) return null;
  const [offer] = await tx`insert into slot_offers (clinic_id, doctor_id, starts_at)
    values (${slot.clinicId}, ${slot.doctorId}, ${slot.startsAt}) returning id`;
  for (const m of matches) {
    // sent_at is filled in by deliverPending once the message has actually gone out.
    await tx`insert into slot_offer_recipients (clinic_id, offer_id, waitlist_entry_id, contact_id)
      values (${slot.clinicId}, ${offer.id}, ${m.entry_id}, ${m.contact_id})`;
  }
  return { offerId: offer.id, recipients: matches.map((m) => ({ contactId: m.contact_id, waitlistEntryId: m.entry_id })) };
}

/** Booking hook: offer the freed slot and return the messages to send after commit. */
export async function onSlotFreed(tx: Tx, slot: FreedSlot, now: Date): Promise<PendingSend[]> {
  const offer = await createOfferForSlot(tx, slot, now);
  if (!offer) return [];
  const [info] = await tx`select d.name, c.timezone from doctors d join clinics c on c.id = d.clinic_id where d.id = ${slot.doctorId}`;
  const out = offerMessage(offer.offerId, info.name, slot.startsAt, info.timezone);
  return offer.recipients.map((r) => ({ clinicId: slot.clinicId, contactId: r.contactId, out, offerId: offer.offerId }));
}

export type ClaimResult =
  | { status: "booked"; appointmentId: string; patientName: string; doctorName: string; startsAt: Date }
  | { status: "already_yours"; appointmentId: string }
  | { status: "taken" }
  | { status: "expired" }
  | { status: "not_recipient" };

/** First YES wins. The offer row is locked, so simultaneous taps are handled one at a time. */
export async function claimOfferTx(tx: Tx, offerId: string, contactId: string, now: Date): Promise<ClaimResult> {
  const [offer] = await tx`select o.*, c.waitlist_offer_cutoff_minutes as cutoff
    from slot_offers o join clinics c on c.id = o.clinic_id where o.id = ${offerId} for update of o`;
  if (!offer) return { status: "not_recipient" };
  const [rcp] = await tx`select * from slot_offer_recipients where offer_id = ${offerId} and contact_id = ${contactId}`;
  if (!rcp) return { status: "not_recipient" };

  if (offer.status === "claimed") {
    if (rcp.response === "yes") return { status: "already_yours", appointmentId: offer.claimed_appointment_id };
    await tx`update slot_offer_recipients set response = 'late' where id = ${rcp.id}`;
    return { status: "taken" };
  }
  const tooLate = offer.starts_at.getTime() - now.getTime() <= offer.cutoff * 60_000;
  if (offer.status === "expired" || tooLate) {
    await tx`update slot_offers set status = 'expired' where id = ${offerId} and status = 'open'`;
    return { status: "expired" };
  }

  // The waiter must still be waiting, not deleted, and not opted out (offers can be tapped hours later).
  const [entry] = await tx`select w.patient_id, p.name from waitlist_entries w
    join patients p on p.id = w.patient_id join contacts c on c.id = p.contact_id
    where w.id = ${rcp.waitlist_entry_id} and w.status = 'waiting' and not p.deleted and not c.opted_out`;
  if (!entry) {
    await tx`update slot_offer_recipients set response = 'late' where id = ${rcp.id}`;
    return { status: "expired" };
  }
  const booked = await bookAppointment(tx, {
    clinicId: offer.clinic_id, doctorId: offer.doctor_id, patientId: entry.patient_id, startsAt: offer.starts_at,
    source: "waitlist", sendWhatsapp: true, now,
  });
  if (!booked.ok) {
    // Someone (e.g. reception) took the slot another way.
    await tx`update slot_offers set status = 'expired' where id = ${offerId}`;
    await tx`update slot_offer_recipients set response = 'late' where id = ${rcp.id}`;
    return { status: "taken" };
  }
  await tx`update slot_offers set status = 'claimed', claimed_by_patient_id = ${entry.patient_id},
    claimed_appointment_id = ${booked.appointmentId} where id = ${offerId}`;
  await tx`update waitlist_entries set status = 'fulfilled' where id = ${rcp.waitlist_entry_id}`;
  await tx`update slot_offer_recipients set response = 'yes' where id = ${rcp.id}`;
  const [d] = await tx`select name from doctors where id = ${offer.doctor_id}`;
  return { status: "booked", appointmentId: booked.appointmentId, patientName: entry.name, doctorName: d.name, startsAt: offer.starts_at };
}

export function claimOffer(offerId: string, contactId: string, now: Date): Promise<ClaimResult> {
  return asService((tx) => claimOfferTx(tx, offerId, contactId, now));
}

/** Closes open offers whose slot is now inside the cutoff. */
export async function expireOffers(now: Date): Promise<number> {
  return asService(async (tx) => {
    const res = await tx`update slot_offers o set status = 'expired' from clinics c
      where c.id = o.clinic_id and o.status = 'open'
        and o.starts_at - make_interval(mins => c.waitlist_offer_cutoff_minutes) <= ${now}`;
    return res.count;
  });
}
