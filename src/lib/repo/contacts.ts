import type { Tx } from "../db";
import type { Relation } from "../bot/types";

export type Contact = {
  id: string;
  clinic_id: string;
  phone: string;
  display_name: string | null;
  wa_consent: boolean;
  wa_consent_source: "inbound_message" | "staff_ticked" | null;
  opted_out: boolean;
  is_simulator: boolean;
};

export type Patient = { id: string; clinic_id: string; contact_id: string; name: string; relation: Relation; deleted: boolean };

/** A message from a number means the person has contacted the clinic: create the contact and record consent. */
export async function upsertContactOnInbound(
  tx: Tx, clinicId: string, phone: string, displayName: string | undefined, isSimulator: boolean, now: Date,
): Promise<Contact> {
  const [c] = await tx<Contact[]>`
    insert into contacts (clinic_id, phone, display_name, wa_consent, wa_consent_source, wa_consent_at, is_simulator)
    values (${clinicId}, ${phone}, ${displayName ?? null}, true, 'inbound_message', ${now}, ${isSimulator})
    on conflict (clinic_id, phone) do update set
      display_name = coalesce(excluded.display_name, contacts.display_name),
      wa_consent = true,
      -- A number that reaches us for real stops being a demo number.
      is_simulator = contacts.is_simulator and excluded.is_simulator,
      wa_consent_source = coalesce(contacts.wa_consent_source, 'inbound_message'),
      wa_consent_at = coalesce(contacts.wa_consent_at, excluded.wa_consent_at)
    returning *`;
  return c;
}

export async function getContact(tx: Tx, id: string): Promise<Contact | null> {
  const [c] = await tx<Contact[]>`select * from contacts where id = ${id}`;
  return c ?? null;
}

export async function listPatients(tx: Tx, contactId: string): Promise<Patient[]> {
  return tx<Patient[]>`select * from patients where contact_id = ${contactId} and not deleted order by created_at, name`;
}

export async function getPatientForContact(tx: Tx, contactId: string, patientId: string): Promise<Patient | null> {
  const [p] = await tx<Patient[]>`select * from patients where id = ${patientId} and contact_id = ${contactId} and not deleted`;
  return p ?? null;
}

export async function createPatient(tx: Tx, contact: Contact, name: string, relation: Relation): Promise<Patient> {
  const [p] = await tx<Patient[]>`insert into patients (clinic_id, contact_id, name, relation)
    values (${contact.clinic_id}, ${contact.id}, ${name}, ${relation}) returning *`;
  return p;
}
