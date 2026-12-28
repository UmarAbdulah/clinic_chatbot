import { describe, it, expect, beforeEach } from "vitest";
// Deliberately NOT importing "@/lib/wire": booking must wire itself.
import { asService } from "@/lib/db";
import { bookAppointment } from "@/lib/booking";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

beforeEach(resetDb);

describe("automatic wiring", () => {
  it("schedules reminders even when the caller never imported the wiring module", async () => {
    await asService(async (tx) => {
      const clinic = await makeClinic(tx);
      const doctor = await makeDoctor(tx, clinic.id);
      const patient = await makePatient(tx, (await makeContact(tx, clinic.id)).id);
      const r = await bookAppointment(tx, {
        clinicId: clinic.id, doctorId: doctor.id, patientId: patient.id, startsAt: new Date("2027-01-07T10:00:00Z"),
        source: "staff", sendWhatsapp: true, now: new Date("2027-01-04T08:00:00Z"),
      });
      expect(r.ok).toBe(true);
    });
    const [{ n }] = await asService((tx) => tx`select count(*)::int n from reminders`);
    expect(n).toBe(2);
  });
});
