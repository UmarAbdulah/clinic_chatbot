import { describe, it, expect, beforeEach } from "vitest";
import { asService } from "@/lib/db";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

beforeEach(resetDb);

async function setup() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id);
    const contact = await makeContact(tx, clinic.id);
    const patient = await makePatient(tx, contact.id);
    return { clinic, doctor, patient };
  });
}

const insertAppt = (tx: any, c: any, status: string) =>
  tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, status, source)
     values (${c.clinic.id}, ${c.doctor.id}, ${c.patient.id}, '2027-01-05T10:00Z', '2027-01-05T10:15Z', ${status}, 'staff')`;

describe("schema", () => {
  it("rejects double booking of an active slot", async () => {
    const c = await setup();
    await asService((tx) => insertAppt(tx, c, "booked"));
    await expect(asService((tx) => insertAppt(tx, c, "confirmed"))).rejects.toMatchObject({ code: "23505" });
  });

  it("allows a new booking where the old one was cancelled", async () => {
    const c = await setup();
    await asService((tx) => insertAppt(tx, c, "cancelled"));
    await expect(asService((tx) => insertAppt(tx, c, "booked"))).resolves.toBeDefined();
  });

  it("keeps contact phone unique per clinic only", async () => {
    await asService(async (tx) => {
      const a = await makeClinic(tx);
      const b = await makeClinic(tx);
      await makeContact(tx, a.id, { phone: "+447700900001" });
      await makeContact(tx, b.id, { phone: "+447700900001" });
    });
    await expect(
      asService(async (tx) => {
        const [a] = await tx`select id from clinics order by created_at limit 1`;
        await makeContact(tx, a.id, { phone: "+447700900001" });
      }),
    ).rejects.toMatchObject({ code: "23505" });
  });
});
