import { describe, it, expect, beforeEach } from "vitest";
import "@/lib/wire";
import { asService } from "@/lib/db";
import { bookAppointment } from "@/lib/booking";
import { sendDueReminders } from "@/lib/reminders";
import { audit, deletePatient, exportPatientData, purgeOldMessages } from "@/lib/privacy";
import { simulatorChannel } from "@/lib/channels/simulator";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient, makeUser } from "../factories";

beforeEach(resetDb);

const NOW = new Date("2027-01-04T08:00:00Z");

async function world() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    const contact = await makeContact(tx, clinic.id, { phone: "+447700900123" });
    const patient = await makePatient(tx, contact.id, { name: "Sara Khan" });
    const r = await bookAppointment(tx, {
      clinicId: clinic.id, doctorId: doctor.id, patientId: patient.id, startsAt: new Date("2027-01-07T10:00:00Z"),
      source: "whatsapp", sendWhatsapp: true, now: NOW,
    });
    if (!r.ok) throw new Error("setup");
    await tx`insert into messages (clinic_id, contact_id, direction, channel, type, body, created_at) values
      (${clinic.id}, ${contact.id}, 'in', 'whatsapp', 'text', '{"text":"old"}', ${new Date("2025-11-25T00:00:00Z")}),
      (${clinic.id}, ${contact.id}, 'in', 'whatsapp', 'text', '{"text":"new"}', ${new Date("2026-12-30T00:00:00Z")})`;
    await tx`insert into waitlist_entries (clinic_id, patient_id) values (${clinic.id}, ${patient.id})`;
    const user = await makeUser(tx, "staff@clinic.test");
    return { clinic, contact, patient, user, apptId: r.appointmentId };
  });
}

describe("retention", () => {
  it("clears message text older than the clinic's retention period only", async () => {
    await world();
    expect(await purgeOldMessages(NOW)).toBe(1);
    const rows = await asService((tx) => tx`select body from messages order by created_at`);
    expect(rows.map((r) => r.body)).toEqual([null, { text: "new" }]);
  });
});

describe("export", () => {
  it("returns everything held about a patient", async () => {
    const w = await world();
    const data = await asService((tx) => exportPatientData(tx, w.patient.id));
    expect(Object.keys(data).sort()).toEqual(["appointments", "contact", "messages", "patient", "waitlist"]);
    expect(data.patient.name).toBe("Sara Khan");
    expect(data.appointments).toHaveLength(1);
    expect(data.messages).toHaveLength(2);
    expect(data.waitlist).toHaveLength(1);
  });
});

describe("delete", () => {
  it("erases personal data, cancels future bookings, and stops reminders (Review Focus 5)", async () => {
    const w = await world();
    await asService((tx) => deletePatient(tx, w.patient.id, w.user.id, NOW));
    const [p] = await asService((tx) => tx`select name, deleted from patients`);
    expect(p).toEqual({ name: "Deleted patient", deleted: true });
    const [c] = await asService((tx) => tx`select phone, opted_out, wa_consent, display_name from contacts`);
    expect(c.phone).toMatch(/^deleted:/);
    expect(c).toMatchObject({ opted_out: true, wa_consent: false, display_name: null });
    const [a] = await asService((tx) => tx`select status from appointments`);
    expect(a.status).toBe("cancelled");
    const msgs = await asService((tx) => tx`select body from messages`);
    expect(msgs.every((m) => m.body === null)).toBe(true);
    const [wl] = await asService((tx) => tx`select status from waitlist_entries`);
    expect(wl.status).toBe("cancelled");
    expect((await sendDueReminders(new Date("2027-01-06T10:01:00Z"), () => simulatorChannel)).sent).toBe(0);
    const [log] = await asService((tx) => tx`select action, target, user_id from audit_log`);
    expect(log).toEqual({ action: "delete_patient", target: w.patient.id, user_id: w.user.id });
  });

  it("keeps the phone number when other family members remain", async () => {
    const w = await world();
    await asService((tx) => makePatient(tx, w.contact.id, { name: "Ali Khan" }));
    await asService((tx) => deletePatient(tx, w.patient.id, w.user.id, NOW));
    const [c] = await asService((tx) => tx`select phone from contacts`);
    expect(c.phone).toBe("+447700900123");
  });
});

describe("audit", () => {
  it("writes an audit row", async () => {
    const w = await world();
    await asService((tx) => audit(tx, { clinicId: w.clinic.id, userId: w.user.id, action: "view_patient", target: w.patient.id }));
    const [log] = await asService((tx) => tx`select action from audit_log`);
    expect(log.action).toBe("view_patient");
  });
});

describe("review fixes: erasure on a shared phone", () => {
  it("clears message text and bot memory even when family members remain", async () => {
    const w = await world();
    await asService(async (tx) => {
      await makePatient(tx, w.contact.id, { name: "Ali Khan" });
      await tx`insert into conversations (clinic_id, contact_id, state) values (${w.clinic.id}, ${w.contact.id}, '{"step":"ask_relation","pendingName":"Sara Khan"}')`;
    });
    await asService((tx) => deletePatient(tx, w.patient.id, w.user.id, NOW));
    const msgs = await asService((tx) => tx`select body from messages`);
    expect(msgs.every((m) => m.body === null)).toBe(true);
    const [conv] = await asService((tx) => tx`select state from conversations`);
    expect(conv.state).toEqual({ step: "idle" });
  });
});
