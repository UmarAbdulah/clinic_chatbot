import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { asService } from "@/lib/db";
import { getClinic } from "@/lib/repo/clinics";
import {
  bookAppointment, cancelAppointment, rescheduleAppointment, freeSlotsFor, registerBookingHooks, clearBookingHooks,
} from "@/lib/booking";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

const NOW = new Date("2027-01-04T08:00:00Z"); // Monday 08:00 London
const SLOT = new Date("2027-01-05T10:00:00Z"); // Tuesday 10:00

beforeEach(resetDb);
afterEach(clearBookingHooks);

async function world() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    const doctor2 = await makeDoctor(tx, clinic.id, { name: "Dr James Carter", hours: [{ weekday: 2, start: "13:00", end: "14:00" }, { weekday: 2, start: "17:00", end: "18:00" }] });
    const patient = await makePatient(tx, (await makeContact(tx, clinic.id)).id);
    const other = await makePatient(tx, (await makeContact(tx, clinic.id)).id, { name: "Tom Reed" });
    return { clinic, doctor, doctor2, patient, other };
  });
}

const book = (w: any, o: Partial<Parameters<typeof bookAppointment>[1]> = {}) =>
  asService((tx) =>
    bookAppointment(tx, {
      clinicId: w.clinic.id, doctorId: w.doctor.id, patientId: w.patient.id, startsAt: SLOT,
      source: "whatsapp", sendWhatsapp: true, now: NOW, ...o,
    }),
  );

describe("bookAppointment", () => {
  it("books a free slot", async () => {
    const w = await world();
    const r = await book(w);
    expect(r.ok).toBe(true);
  });

  it("refuses a slot that is already taken", async () => {
    const w = await world();
    await book(w);
    expect(await book(w, { patientId: w.other.id })).toEqual({ ok: false, reason: "slot_taken" });
  });

  it("refuses a slot in the past", async () => {
    const w = await world();
    expect(await book(w, { startsAt: new Date("2027-01-04T07:00:00Z") })).toEqual({ ok: false, reason: "not_available" });
  });

  it("refuses a slot during time off", async () => {
    const w = await world();
    await asService((tx) => tx`insert into doctor_time_off (clinic_id, doctor_id, starts_at, ends_at)
      values (${w.clinic.id}, ${w.doctor.id}, '2027-01-05T09:00Z', '2027-01-05T12:00Z')`);
    expect(await book(w)).toEqual({ ok: false, reason: "not_available" });
  });

  it("refuses a time that isn't on the slot grid", async () => {
    const w = await world();
    expect(await book(w, { startsAt: new Date("2027-01-05T10:07:00Z") })).toEqual({ ok: false, reason: "not_available" });
  });

  it("calls the onBooked hook", async () => {
    const w = await world();
    const seen: string[] = [];
    registerBookingHooks({ onBooked: async (_tx, id) => void seen.push(id) });
    const r = await book(w);
    expect(r.ok && seen).toEqual([r.ok && r.appointmentId]);
  });
});

describe("cancelAppointment", () => {
  it("cancels once, frees the slot and reports it to the onSlotFreed hook", async () => {
    const w = await world();
    const freed: any[] = [];
    registerBookingHooks({ onSlotFreed: async (_tx, slot) => { freed.push(slot); return []; } });
    const r = await book(w);
    if (!r.ok) throw new Error("setup");
    const c1 = await asService((tx) => cancelAppointment(tx, { appointmentId: r.appointmentId, by: "patient", now: NOW }));
    const c2 = await asService((tx) => cancelAppointment(tx, { appointmentId: r.appointmentId, by: "patient", now: NOW }));
    expect(c1.cancelled).toBe(true);
    expect(c2.cancelled).toBe(false);
    expect(freed).toEqual([{ clinicId: w.clinic.id, doctorId: w.doctor.id, startsAt: SLOT }]);
    const [a] = await asService((tx) => tx`select status, cancelled_by from appointments where id = ${r.appointmentId}`);
    expect(a).toMatchObject({ status: "cancelled", cancelled_by: "patient" });
    expect((await book(w, { patientId: w.other.id })).ok).toBe(true);
  });

  it("marks pending reminders as skipped", async () => {
    const w = await world();
    const r = await book(w);
    if (!r.ok) throw new Error("setup");
    await asService((tx) => tx`insert into reminders (clinic_id, appointment_id, offset_minutes, send_at)
      values (${w.clinic.id}, ${r.appointmentId}, 120, '2027-01-05T08:00Z')`);
    await asService((tx) => cancelAppointment(tx, { appointmentId: r.appointmentId, by: "staff", now: NOW }));
    const [rem] = await asService((tx) => tx`select status from reminders`);
    expect(rem.status).toBe("skipped");
  });
});

describe("rescheduleAppointment", () => {
  it("books the new time, then cancels the old one", async () => {
    const w = await world();
    const r = await book(w);
    if (!r.ok) throw new Error("setup");
    const newAt = new Date("2027-01-05T11:00:00Z");
    const m = await asService((tx) => rescheduleAppointment(tx, { appointmentId: r.appointmentId, newDoctorId: w.doctor.id, newStartsAt: newAt, now: NOW }));
    expect(m.ok).toBe(true);
    const rows = await asService((tx) => tx`select starts_at, status from appointments order by starts_at`);
    expect(rows.map((x) => [x.starts_at.toISOString(), x.status])).toEqual([
      [SLOT.toISOString(), "cancelled"], [newAt.toISOString(), "booked"],
    ]);
  });

  it("leaves the old appointment untouched when the new time is taken", async () => {
    const w = await world();
    const r = await book(w);
    const takenAt = new Date("2027-01-05T11:00:00Z");
    await book(w, { patientId: w.other.id, startsAt: takenAt });
    if (!r.ok) throw new Error("setup");
    const m = await asService((tx) => rescheduleAppointment(tx, { appointmentId: r.appointmentId, newDoctorId: w.doctor.id, newStartsAt: takenAt, now: NOW }));
    expect(m).toEqual({ ok: false, reason: "slot_taken" });
    const [a] = await asService((tx) => tx`select status from appointments where id = ${r.appointmentId}`);
    expect(a.status).toBe("booked");
  });
});

describe("freeSlotsFor", () => {
  it("merges doctors for 'any doctor'", async () => {
    const w = await world();
    const slots = await asService(async (tx) => freeSlotsFor(tx, await getClinic(tx, w.clinic.id), { any: true }, "2027-01-05", NOW));
    const doctors = new Set(slots.map((s) => s.doctorId));
    expect(doctors).toEqual(new Set([w.doctor.id, w.doctor2.id]));
    // 13:00 is offered by both doctors but appears once
    expect(slots.filter((s) => s.at.toISOString() === "2027-01-05T13:00:00.000Z")).toHaveLength(1);
  });

  it("filters 'any doctor' by specialty", async () => {
    const w = await world();
    await asService((tx) => tx`update doctors set specialty = 'Dentist' where id = ${w.doctor2.id}`);
    const slots = await asService(async (tx) =>
      freeSlotsFor(tx, await getClinic(tx, w.clinic.id), { any: true, specialty: "Dentist" }, "2027-01-05", NOW));
    expect(new Set(slots.map((s) => s.doctorId))).toEqual(new Set([w.doctor2.id]));
  });
});

describe("review fixes: clinic boundaries", () => {
  it("refuses to book another clinic's doctor or patient", async () => {
    const w = await world();
    const other = await asService(async (tx) => {
      const c2 = await makeClinic(tx);
      const d2 = await makeDoctor(tx, c2.id);
      const p2 = await makePatient(tx, (await makeContact(tx, c2.id)).id);
      return { d2, p2 };
    });
    expect(await book(w, { doctorId: other.d2.id })).toEqual({ ok: false, reason: "not_available" });
    expect(await book(w, { patientId: other.p2.id })).toEqual({ ok: false, reason: "not_available" });
  });
});
