import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { POST } from "@/app/api/cron/tick/route";
import { asService } from "@/lib/db";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

beforeEach(resetDb);
afterEach(() => vi.useRealTimers());

const tick = (secret?: string) =>
  POST(new Request("https://clinic.test/api/cron/tick", { method: "POST", headers: secret ? { "x-cron-secret": secret } : {} }));

describe("cron tick", () => {
  it("refuses calls without the secret", async () => {
    expect((await tick()).status).toBe(401);
    expect((await tick("wrong")).status).toBe(401);
  });

  it("sends due reminders and reports counts", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-04T08:00:00Z"));
    const { apptId } = await asService(async (tx) => {
      const clinic = await makeClinic(tx); // simulator mode
      const doctor = await makeDoctor(tx, clinic.id);
      const patient = await makePatient(tx, (await makeContact(tx, clinic.id)).id);
      const [a] = await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source)
        values (${clinic.id}, ${doctor.id}, ${patient.id}, '2027-01-04T10:00Z', '2027-01-04T10:15Z', 'whatsapp') returning id`;
      await tx`insert into reminders (clinic_id, appointment_id, offset_minutes, send_at)
        values (${clinic.id}, ${a.id}, 120, '2027-01-04T08:00Z')`;
      return { apptId: a.id };
    });
    const res = await tick(process.env.CRON_SECRET);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reminders: { sent: 1, skipped: 0 }, offersExpired: 0, purged: 0 });
    const [m] = await asService((tx) => tx`select type, body from messages where direction = 'out'`);
    expect(m.type).toBe("template");
    expect(m.body.buttons[0].id).toBe(`rem:confirm:${apptId}`);
  });
});
