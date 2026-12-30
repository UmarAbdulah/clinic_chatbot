import { describe, it, expect, beforeEach } from "vitest";
import { asService, asUser } from "@/lib/db";
import { resetDb, makeClinic, makeContact, makeDoctor, makePatient, makeUser, makeMember } from "../factories";

beforeEach(resetDb);

const PATIENT_TABLES = ["contacts", "patients", "appointments", "conversations", "messages", "waitlist_entries", "doctors", "doctor_hours", "clinic_members", "audit_log"];

async function setup() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id);
    const contact = await makeContact(tx, clinic.id);
    const patient = await makePatient(tx, contact.id);
    await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source)
      values (${clinic.id}, ${doctor.id}, ${patient.id}, '2027-01-05T09:00Z', '2027-01-05T09:15Z', 'staff')`;
    await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, status)
      values (${clinic.id}, ${doctor.id}, ${patient.id}, '2027-01-06T09:00Z', '2027-01-06T09:15Z', 'staff', 'cancelled')`;
    await tx`insert into conversations (clinic_id, contact_id) values (${clinic.id}, ${contact.id})`;
    await tx`insert into messages (clinic_id, contact_id, direction, channel, type, status, pricing_category, billable, created_at)
      values (${clinic.id}, ${contact.id}, 'out', 'whatsapp', 'template', 'delivered', 'utility', true, '2027-01-10T12:00Z')`;
    await tx`insert into waitlist_entries (clinic_id, patient_id) values (${clinic.id}, ${patient.id})`;
    const member = await makeUser(tx, "staff@a.test");
    await makeMember(tx, member.id, clinic.id, "staff");
    const admin = await makeUser(tx, "admin@floeai.dev");
    await tx`insert into platform_admins (user_id) values (${admin.id})`;
    await tx`insert into audit_log (clinic_id, user_id, action, target) values (${clinic.id}, ${member.id}, 'view_patient', ${patient.id})`;
    return { clinic, contact, patient, member, admin };
  });
}

const count = async (userId: string, table: string) =>
  (await asUser(userId, (tx) => tx`select count(*)::int as n from ${tx(table)}`))[0].n as number;

describe("a FloeAI admin has no access to patient data", () => {
  it("reads nothing from any table holding it, while the clinic still can", async () => {
    const s = await setup();
    for (const table of PATIENT_TABLES) {
      expect(await count(s.admin.id, table), `admin ${table}`).toBe(0);
      expect(await count(s.member.id, table), `member ${table}`).toBeGreaterThan(0);
    }
  });

  it("has no rule letting it into any other table that belongs to a clinic", async () => {
    const rows = await asService((tx) => tx`
      select tablename, policyname from pg_policies
      where schemaname = 'public' and coalesce(qual, '') like '%is_platform_admin%'
        and tablename in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'clinic_id')
      order by 1`);
    expect(rows.map((r) => r.tablename)).toEqual(["wa_templates"]);
  });

  it("cannot change or delete patient data, or delete a clinic", async () => {
    const s = await setup();
    expect((await asUser(s.admin.id, (tx) => tx`update patients set name = 'x'`)).count).toBe(0);
    expect((await asUser(s.admin.id, (tx) => tx`delete from messages`)).count).toBe(0);
    expect((await asUser(s.admin.id, (tx) => tx`delete from clinics`)).count).toBe(0);
    await expect(asUser(s.admin.id, (tx) => tx`insert into contacts (clinic_id, phone) values (${s.clinic.id}, '+447700900999')`))
      .rejects.toMatchObject({ code: "42501" });
  });

  it("cannot let itself or anyone else into a clinic", async () => {
    const s = await setup();
    const other = await asService((tx) => makeUser(tx, "alt@floeai.dev"));
    for (const id of [s.admin.id, other.id]) {
      await expect(asUser(s.admin.id, (tx) => makeMember(tx, id, s.clinic.id, "staff"))).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("gets nothing even if a clinic has added it to the team", async () => {
    const s = await setup();
    await asService((tx) => makeMember(tx, s.admin.id, s.clinic.id, "staff"));
    for (const table of PATIENT_TABLES) expect(await count(s.admin.id, table), table).toBe(0);
  });

  it("still gets totals, which nobody else can ask for", async () => {
    const s = await setup();
    const stats = (id: string) => asUser(id, async (tx) => ({
      messages: [...(await tx`select * from admin_message_counts(${s.clinic.id}, '2027-01-01')`)].map((r) => ({ ...r })),
      appointments: (await tx`select admin_appointment_count(${s.clinic.id}, '2027-01-01') as n`)[0].n,
    }));
    expect(await stats(s.admin.id)).toEqual({ messages: [{ category: "utility", total: 1, billable: 1 }], appointments: 1 });
    expect(await stats(s.member.id)).toEqual({ messages: [], appointments: null });
    await expect(asService(async (tx) => {
      await tx`set local role anon`;
      return tx`select admin_appointment_count(${s.clinic.id}, '2027-01-01')`;
    })).rejects.toMatchObject({ code: "42501" });
  });
});
