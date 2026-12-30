// The dashboard works out free times in one go. It must agree with the booking engine, which decides what can be booked.
import { describe, it, expect, beforeEach } from "vitest";
import { asService } from "@/lib/db";
import { freeSlotsFor } from "@/lib/booking";
import { freeOn, hoursOn } from "@/lib/dashboard/today";
import { listActiveDoctors } from "@/lib/repo/doctors";
import { getClinic } from "@/lib/repo/clinics";
import { addDaysToDate } from "@/lib/time";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

beforeEach(resetDb);
const NOW = new Date("2027-01-04T10:20:00Z");

describe("free times on the dashboard", () => {
  it("match the booking engine, with bookings, time off, part-week doctors and a cancellation", async () => {
    await asService(async (tx) => {
      const { id } = await makeClinic(tx);
      const a = await makeDoctor(tx, id);
      const b = await makeDoctor(tx, id, { slot_minutes: 30, hours: [{ weekday: 2, start: "13:00", end: "16:00" }, { weekday: 2, start: "09:00", end: "11:00" }] });
      const patient = await makePatient(tx, (await makeContact(tx, id)).id);
      for (const [doctor, at, status] of [[a.id, "2027-01-04T11:00Z", "booked"], [a.id, "2027-01-05T09:00Z", "confirmed"], [b.id, "2027-01-05T13:00Z", "cancelled"]]) {
        await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, status)
          values (${id}, ${doctor}, ${patient.id}, ${at}, ${at}, 'staff', ${status})`;
      }
      await tx`insert into doctor_time_off (clinic_id, doctor_id, starts_at, ends_at) values (${id}, ${a.id}, '2027-01-06T00:00Z', '2027-01-07T12:00Z')`;

      const clinic = await getClinic(tx, id);
      const doctors = await listActiveDoctors(tx, id);
      let seen = 0;
      for (let i = -1; i <= clinic.booking_horizon_days + 1; i++) {
        const date = addDaysToDate("2027-01-04", i);
        const engine: string[] = [];
        for (const d of doctors) for (const s of await freeSlotsFor(tx, clinic, { id: d.id }, date, NOW)) engine.push(`${d.id} ${s.at.toISOString()}`);
        expect((await freeOn(tx, clinic, doctors, date, NOW)).map((f) => `${f.doctorId} ${f.at}`), date).toEqual(engine);
        seen += engine.length;
      }
      expect(seen).toBeGreaterThan(100);
      expect((await hoursOn(tx, clinic, "2027-01-05")).map((h) => [h.from, h.to]).sort()).toEqual([[540, 1020], [540, 660], [780, 960]].sort());
    });
  });
});
