import { describe, it, expect, beforeEach } from "vitest";
import "@/lib/wire";
import { asService } from "@/lib/db";
import { bookAppointment, cancelAppointment } from "@/lib/booking";
import { sendDueReminders } from "@/lib/reminders";
import type { Channel } from "@/lib/channels/types";
import type { Outbound } from "@/lib/bot/types";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";

beforeEach(resetDb);

const NOW = new Date("2027-01-04T08:00:00Z"); // Monday 08:00 London

function fakeChannel() {
  const sent: { to: string; out: Outbound }[] = [];
  const channel: Channel = { kind: "simulator", send: async (to, out) => { sent.push({ to, out }); return { messageId: `m${sent.length}` }; } };
  return { sent, channelFor: () => channel };
}

async function world(contactOverrides = {}) {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    const contact = await makeContact(tx, clinic.id, { phone: "+447700900123", ...contactOverrides });
    const patient = await makePatient(tx, contact.id, { name: "Sara Khan" });
    return { clinic, doctor, contact, patient };
  });
}

const book = (w: any, startsAt: Date, sendWhatsapp = true) =>
  asService(async (tx) => {
    const r = await bookAppointment(tx, {
      clinicId: w.clinic.id, doctorId: w.doctor.id, patientId: w.patient.id, startsAt, source: "whatsapp", sendWhatsapp, now: NOW,
    });
    if (!r.ok) throw new Error("setup: " + r.reason);
    return r.appointmentId;
  });

const reminderRows = () => asService((tx) => tx`select offset_minutes, send_at, status from reminders order by offset_minutes desc`);

describe("scheduling", () => {
  it("creates 24 h and 2 h reminders for a booking 3 days ahead", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"));
    const rows = await reminderRows();
    expect(rows.map((r) => [r.offset_minutes, r.send_at.toISOString()])).toEqual([
      [1440, "2027-01-06T10:00:00.000Z"],
      [120, "2027-01-07T08:00:00.000Z"],
    ]);
  });

  it("creates none for a booking 1 hour ahead, one for 5 hours ahead", async () => {
    const w = await world();
    await book(w, new Date("2027-01-04T09:00:00Z"));
    expect(await reminderRows()).toHaveLength(0);
    await book(w, new Date("2027-01-04T13:00:00Z"));
    expect((await reminderRows()).map((r) => r.offset_minutes)).toEqual([120]);
  });

  it("creates none when the patient doesn't want WhatsApp messages", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"), false);
    expect(await reminderRows()).toHaveLength(0);
  });

  it("creates none for an opted-out contact (Review Focus 5)", async () => {
    const w = await world({ opted_out: true });
    await book(w, new Date("2027-01-07T10:00:00Z"));
    expect(await reminderRows()).toHaveLength(0);
  });
});

describe("sending", () => {
  it("sends a due reminder once, as a template with three buttons", async () => {
    const w = await world();
    const id = await book(w, new Date("2027-01-07T10:00:00Z"));
    const ch = fakeChannel();
    const due = new Date("2027-01-06T10:01:00Z");
    expect(await sendDueReminders(due, ch.channelFor)).toEqual({ sent: 1, skipped: 0 });
    expect(await sendDueReminders(due, ch.channelFor)).toEqual({ sent: 0, skipped: 0 });
    expect(ch.sent).toEqual([{
      to: "+447700900123",
      out: {
        kind: "template", purpose: "reminder",
        params: ["Sara Khan", "Dr Anita Sharma", "Thu 7 Jan", "10:00 am"],
        buttons: [
          { id: `rem:confirm:${id}`, title: "Confirm" },
          { id: `rem:cancel:${id}`, title: "Cancel" },
          { id: `rem:resched:${id}`, title: "Reschedule" },
        ],
      },
    }]);
  });

  it("skips reminders for contacts who opted out after booking (Review Focus 5)", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"));
    await asService((tx) => tx`update contacts set opted_out = true`);
    const ch = fakeChannel();
    expect(await sendDueReminders(new Date("2027-01-06T10:01:00Z"), ch.channelFor)).toEqual({ sent: 0, skipped: 1 });
    expect(ch.sent).toHaveLength(0);
  });

  it("skips reminders for deleted patients", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"));
    await asService((tx) => tx`update patients set deleted = true`);
    const ch = fakeChannel();
    expect((await sendDueReminders(new Date("2027-01-06T10:01:00Z"), ch.channelFor)).sent).toBe(0);
  });

  it("does not send for a cancelled appointment", async () => {
    const w = await world();
    const id = await book(w, new Date("2027-01-07T10:00:00Z"));
    await asService((tx) => cancelAppointment(tx, { appointmentId: id, by: "patient", now: NOW }));
    const ch = fakeChannel();
    expect(await sendDueReminders(new Date("2027-01-07T09:00:00Z"), ch.channelFor)).toEqual({ sent: 0, skipped: 0 });
  });

  it("retries a failed send on later runs and gives up after 3 attempts", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"));
    const broken: Channel = { kind: "whatsapp", send: async () => { throw new Error("boom"); } };
    const due = new Date("2027-01-06T10:01:00Z");
    await sendDueReminders(due, () => broken);
    expect((await reminderRows()).map((r) => r.status)).toEqual(["pending", "pending"]);
    await sendDueReminders(due, () => broken);
    await sendDueReminders(due, () => broken);
    expect((await reminderRows()).map((r) => r.status)).toEqual(["failed", "pending"]);
  });

  it("one failed send doesn't undo another reminder that was sent", async () => {
    const w = await world();
    await book(w, new Date("2027-01-07T10:00:00Z"));
    const other = await asService(async (tx) => {
      const c = await makeContact(tx, w.clinic.id, { phone: "+447700900777" });
      return makePatient(tx, c.id, { name: "Tom Reed" });
    });
    await book({ ...w, patient: other }, new Date("2027-01-07T10:15:00Z"));
    const picky: Channel = {
      kind: "simulator",
      send: async (to) => { if (to === "+447700900777") throw new Error("boom"); return { messageId: `m${Math.random()}` }; },
    };
    const r = await sendDueReminders(new Date("2027-01-06T10:20:00Z"), () => picky);
    expect(r.sent).toBe(1);
    const rows = await asService((tx) => tx`select c.phone, r.status from reminders r
      join appointments a on a.id = r.appointment_id join patients p on p.id = a.patient_id join contacts c on c.id = p.contact_id
      where r.offset_minutes = 1440 order by c.phone`);
    expect(rows.map((x) => [x.phone, x.status])).toEqual([["+447700900123", "sent"], ["+447700900777", "pending"]]);
    const [{ n }] = await asService((tx) => tx`select count(*)::int n from messages where direction = 'out'`);
    expect(n).toBe(1);
  });

  it("can force-send all pending reminders for a clinic's simulator contacts", async () => {
    const w = await world({ is_simulator: true });
    await book(w, new Date("2027-01-07T10:00:00Z"));
    const ch = fakeChannel();
    const r = await sendDueReminders(NOW, ch.channelFor, { clinicId: w.clinic.id, simulatorForceAll: true });
    expect(r.sent).toBe(2);
  });
});
