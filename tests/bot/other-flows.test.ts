import { describe, it, expect, beforeEach } from "vitest";
import { asService } from "@/lib/db";
import { bookAppointment } from "@/lib/booking";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";
import { chat, bodies, lastList, lastButtons, NOW } from "./helpers";

beforeEach(resetDb);

const PHONE = "+447700900123";
const SLOT = new Date("2027-01-05T10:00:00Z");

async function world() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx, {
      name: "Sunrise Clinic",
      info: { address: "1 High Street, London", opening_hours: "Mon–Fri 9am–5pm", phone: "020 7946 0000", parking: "Free parking at the back" },
    });
    const doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    await makeDoctor(tx, clinic.id, { name: "Dr James Carter" });
    const contact = await makeContact(tx, clinic.id, { phone: PHONE });
    const patient = await makePatient(tx, contact.id, { name: "Sara Khan" });
    const r = await bookAppointment(tx, {
      clinicId: clinic.id, doctorId: doctor.id, patientId: patient.id, startsAt: SLOT, source: "whatsapp", sendWhatsapp: true, now: NOW,
    });
    if (!r.ok) throw new Error("setup");
    const strangerContact = await makeContact(tx, clinic.id, { phone: "+447700900999" });
    const stranger = await makePatient(tx, strangerContact.id, { name: "Tom Reed" });
    const r2 = await bookAppointment(tx, {
      clinicId: clinic.id, doctorId: doctor.id, patientId: stranger.id, startsAt: new Date("2027-01-05T11:00:00Z"),
      source: "whatsapp", sendWhatsapp: true, now: NOW,
    });
    if (!r2.ok) throw new Error("setup");
    return { clinic, doctor, contact, patient, apptId: r.appointmentId, strangerApptId: r2.appointmentId };
  });
}

const status = (id: string) => asService(async (tx) => (await tx`select status from appointments where id = ${id}`)[0].status);
const activeCount = () => asService(async (tx) => (await tx`select count(*)::int n from appointments where status in ('booked','confirmed')`)[0].n);

describe("my appointments", () => {
  it("lists upcoming appointments with the time as the title", async () => {
    const w = await world();
    const l = lastList(await chat(w.clinic.id, PHONE).tap("menu:mine"));
    expect(l.rows).toEqual([{ id: `appt:${w.apptId}`, title: "Tue 5 Jan, 10:00 am", description: "Sara Khan · Dr Anita Sharma" }]);
  });

  it("says when there are none", async () => {
    const w = await world();
    const out = await chat(w.clinic.id, "+447700900555").tap("menu:mine");
    expect(bodies(out)).toContain("You have no upcoming appointments.");
  });

  it("shows actions for one appointment", async () => {
    const w = await world();
    const b = lastButtons(await chat(w.clinic.id, PHONE).tap(`appt:${w.apptId}`));
    expect(b.body).toContain("Sara Khan with Dr Anita Sharma, Tue 5 Jan, 10:00 am");
    expect(b.buttons.map((x) => x.title)).toEqual(["Cancel", "Reschedule", "Back"]);
  });

  it("the word 'cancel' opens my appointments", async () => {
    const w = await world();
    expect(lastList(await chat(w.clinic.id, PHONE).send("Cancel")).rows[0].id).toBe(`appt:${w.apptId}`);
  });
});

describe("cancel", () => {
  it("cancels from a button and from a reminder button, once", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    expect(bodies(await c.tap(`appt:cancel:${w.apptId}`))).toContain("Cancelled. We hope to see you another time.");
    expect(await status(w.apptId)).toBe("cancelled");
    expect(bodies(await c.tap(`rem:cancel:${w.apptId}`))).toContain("This appointment is already cancelled.");
  });

  it("ignores another contact's appointment id", async () => {
    const w = await world();
    const out = await chat(w.clinic.id, PHONE).tap(`appt:cancel:${w.strangerApptId}`);
    expect(bodies(out)).toContain("Please choose an option below");
    expect(await status(w.strangerApptId)).toBe("booked");
  });
});

describe("reschedule", () => {
  it("moves the appointment and keeps exactly one active booking", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    const days = lastList(await c.tap(`rem:resched:${w.apptId}`));
    const times = lastList(await c.tap(days.rows[1].id));
    const out = await c.tap(times.rows[2].id);
    expect(bodies(out)).toContain("✅ Moved: Sara Khan with Dr Anita Sharma");
    expect(await status(w.apptId)).toBe("cancelled");
    expect(await activeCount()).toBe(2); // the moved one + the stranger's
  });
});

describe("reminder confirm", () => {
  it("confirms and answers the same way when tapped twice", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    const a = bodies(await c.tap(`rem:confirm:${w.apptId}`));
    const b = bodies(await c.tap(`rem:confirm:${w.apptId}`));
    expect(a).toBe("Thanks, see you Tue 5 Jan, 10:00 am.");
    expect(b).toBe(a);
    expect(await status(w.apptId)).toBe("confirmed");
  });
});

describe("clinic info and reception", () => {
  it("shows clinic info with book and reception options", async () => {
    const w = await world();
    const l = lastList(await chat(w.clinic.id, PHONE).tap("menu:info"));
    expect(l.body).toContain("1 High Street, London");
    expect(l.body).toContain("Mon–Fri 9am–5pm");
    expect(l.body).toContain("Free parking at the back");
    expect(l.rows.map((r) => r.id)).toEqual(["menu:book", "menu:staff"]);
  });

  it("hands the chat to reception and goes quiet", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    expect(bodies(await c.tap("menu:staff"))).toContain("someone from reception will reply here shortly");
    expect(await c.send("hello?")).toEqual([]);
  });
});

describe("opt out", () => {
  it("STOP opts out, START opts back in", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    expect(bodies(await c.send("STOP"))).toContain("You won't get any more messages from Sunrise Clinic. Reply START");
    expect((await asService((tx) => tx`select opted_out from contacts where phone = ${PHONE}`))[0].opted_out).toBe(true);
    const back = await c.send("start");
    expect(lastButtons(back).buttons).toHaveLength(3);
    expect((await asService((tx) => tx`select opted_out from contacts where phone = ${PHONE}`))[0].opted_out).toBe(false);
  });

  it("STOP works even while reception is handling the chat", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    await c.tap("menu:staff");
    await c.send("stop");
    expect((await asService((tx) => tx`select opted_out from contacts where phone = ${PHONE}`))[0].opted_out).toBe(true);
  });
});

describe("review fixes", () => {
  it("won't cancel or reschedule an appointment that has already passed", async () => {
    const w = await world();
    const later = () => new Date("2027-01-06T09:00:00Z");
    const c = chat(w.clinic.id, PHONE, { now: later });
    expect(bodies(await c.tap(`rem:cancel:${w.apptId}`))).toContain("This appointment has already passed.");
    expect(bodies(await c.tap(`appt:resched:${w.apptId}`))).toContain("This appointment has already passed.");
    expect(await status(w.apptId)).toBe("booked");
  });

  it("still handles reminder buttons while reception has the chat", async () => {
    const w = await world();
    const c = chat(w.clinic.id, PHONE);
    await c.tap("menu:staff");
    expect(bodies(await c.tap(`rem:confirm:${w.apptId}`))).toContain("Thanks, see you");
    expect(bodies(await c.tap(`appt:cancel:${w.apptId}`))).toContain("Cancelled.");
    expect(await c.send("hello?")).toEqual([]);
  });
});
