import { inject } from "vitest";
import type { Tx } from "@/lib/db";
import { resetTestDb } from "./setup/pg";

export const resetDb = () => resetTestDb(inject("databaseUrl"));

let n = 0;
const uniq = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

type Row = Record<string, any>;
// Rows come back from raw SQL; tests read fields freely.
type AnyRow = any;

async function insert(tx: Tx, table: string, values: Row): Promise<AnyRow> {
  const [row] = await tx`insert into ${tx(table)} ${tx(values)} returning *`;
  return row;
}

export function makeClinic(tx: Tx, o: Row = {}) {
  return insert(tx, "clinics", {
    name: "Sunrise Clinic",
    slug: `clinic-${uniq()}`,
    country: "GB",
    timezone: "Europe/London",
    address: "1 High Street, London",
    info: { address: "1 High Street, London", opening_hours: "Mon–Fri 9am–5pm", phone: "020 7946 0000" },
    ...o,
  });
}

/** Doctor with Mon–Fri 09:00–17:00 hours unless `hours` is given. */
export async function makeDoctor(
  tx: Tx,
  clinicId: string,
  o: Row & { hours?: { weekday: number; start: string; end: string }[] } = {},
) {
  const { hours, ...rest } = o;
  const doctor = await insert(tx, "doctors", { clinic_id: clinicId, name: `Dr ${uniq()}`, specialty: "GP", ...rest });
  const rows = hours ?? [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" }));
  for (const h of rows) {
    await insert(tx, "doctor_hours", {
      clinic_id: clinicId, doctor_id: doctor.id, weekday: h.weekday, start_time: h.start, end_time: h.end,
    });
  }
  return doctor;
}

export function makeContact(tx: Tx, clinicId: string, o: Row = {}) {
  return insert(tx, "contacts", {
    clinic_id: clinicId,
    phone: `+4477009${String(Math.floor(Math.random() * 1e5)).padStart(5, "0")}`,
    wa_consent: true,
    wa_consent_source: "inbound_message",
    wa_consent_at: new Date(),
    ...o,
  });
}

export async function makePatient(tx: Tx, contactId: string, o: Row = {}) {
  const [c] = await tx`select clinic_id from contacts where id = ${contactId}`;
  return insert(tx, "patients", { clinic_id: c.clinic_id, contact_id: contactId, name: "Sara Khan", relation: "self", ...o });
}

export function makeUser(tx: Tx, email: string) {
  return insert(tx, "auth.users" as string, { email });
}

export function makeMember(tx: Tx, userId: string, clinicId: string, role: "owner" | "staff") {
  return insert(tx, "clinic_members", { user_id: userId, clinic_id: clinicId, role });
}
