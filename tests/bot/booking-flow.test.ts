import { describe, it, expect, beforeEach } from "vitest";
import { asService } from "@/lib/db";
import { formatSlot } from "@/lib/time";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";
import { chat, bodies, lastList, lastButtons, NOW } from "./helpers";

beforeEach(resetDb);

async function clinicWith(doctors: { name: string; specialty?: string | null }[]) {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const docs = [];
    for (const d of doctors) docs.push(await makeDoctor(tx, clinic.id, d));
    return { clinic, docs };
  });
}

const twoDoctors = () => clinicWith([{ name: "Dr Anita Sharma" }, { name: "Dr James Carter" }]);

describe("main menu", () => {
  it("greets with the three options", async () => {
    const { clinic } = await twoDoctors();
    const out = await chat(clinic.id).send("hi");
    expect(lastButtons(out).buttons.map((b) => b.title)).toEqual(["Book appointment", "My appointments", "Clinic info"]);
  });

  it("answers unknown text with the menu", async () => {
    const { clinic } = await twoDoctors();
    const out = await chat(clinic.id).send("can I see a doctor tomorrow?");
    expect(bodies(out)).toContain("Please choose an option below");
    expect(lastButtons(out).buttons).toHaveLength(3);
  });
});

describe("booking", () => {
  it("books end to end for a new contact", async () => {
    const { clinic, docs } = await twoDoctors();
    const c = chat(clinic.id);
    expect(bodies(await c.tap("menu:book"))).toContain("What's the patient's full name?");
    const doctorList = lastList(await c.send("Sara Khan"));
    expect(doctorList.rows.map((r) => r.title)).toEqual(["Dr Anita Sharma", "Dr James Carter", "Any doctor"]);
    const days = lastList(await c.tap(`doc:${docs[0].id}`));
    expect(days.rows[0]).toMatchObject({ id: "day:2027-01-04", title: "Today" });
    const times = lastList(await c.tap(days.rows[0].id));
    expect(times.rows.length).toBeLessThanOrEqual(10);
    const out = await c.tap(times.rows[0].id);
    const appts = await asService((tx) => tx`select starts_at, source from appointments`);
    expect(appts).toHaveLength(1);
    expect(appts[0].source).toBe("whatsapp");
    expect(bodies(out)).toContain("Booked: Sara Khan with Dr Anita Sharma");
    expect(bodies(out)).toContain(formatSlot(appts[0].starts_at, "Europe/London"));
    expect(lastButtons(out).buttons.map((b) => b.title)).toEqual(["Cancel", "Reschedule"]);
  });

  it("asks again when the name is too short", async () => {
    const { clinic } = await twoDoctors();
    const c = chat(clinic.id);
    await c.tap("menu:book");
    expect(bodies(await c.send("x"))).toContain("Please type the patient's full name");
  });

  it("skips the doctor step when the clinic has one doctor", async () => {
    const { clinic } = await clinicWith([{ name: "Dr Solo" }]);
    const c = chat(clinic.id);
    await c.tap("menu:book");
    const out = lastList(await c.send("Sara Khan"));
    expect(out.rows[0].id).toMatch(/^day:/);
  });

  it("lets a returning contact book for a family member", async () => {
    const { clinic } = await twoDoctors();
    await asService(async (tx) => {
      const contact = await makeContact(tx, clinic.id, { phone: "+447700900123" });
      await makePatient(tx, contact.id, { name: "Ali Khan" });
      await makePatient(tx, contact.id, { name: "Ammi Khan", relation: "parent" });
    });
    const c = chat(clinic.id);
    const who = lastList(await c.tap("menu:book"));
    expect(who.rows.map((r) => r.title)).toEqual(["Ali Khan", "Ammi Khan", "Someone else"]);
    expect(bodies(await c.tap("pat:new"))).toContain("What's the patient's full name?");
    const rel = lastList(await c.send("Zara Khan"));
    expect(rel.rows.map((r) => r.id)).toEqual(["rel:parent", "rel:child", "rel:spouse", "rel:other"]);
    await c.tap("rel:child");
    const [p] = await asService((tx) => tx`select relation from patients where name = 'Zara Khan'`);
    expect(p.relation).toBe("child");
  });

  it("offers the waitlist when no times are free", async () => {
    const { clinic, docs } = await clinicWith([{ name: "Dr Busy" }, { name: "Dr Away" }]);
    await asService((tx) => tx`delete from doctor_hours where doctor_id = ${docs[0].id}`);
    const c = chat(clinic.id);
    await c.tap("menu:book");
    await c.send("Sara Khan");
    const out = await c.tap(`doc:${docs[0].id}`);
    expect(bodies(out)).toContain("no times are available");
    expect(lastButtons(out).buttons.map((b) => b.id)).toEqual(["wl:join", "back"]);
  });

  it("shows a list after unknown text mid-flow, never a booking", async () => {
    const { clinic, docs } = await twoDoctors();
    const c = chat(clinic.id);
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${docs[0].id}`);
    expect(bodies(await c.send("tuesday pls"))).toContain("Please choose an option below");
  });

  it("stays silent while reception is handling the chat", async () => {
    const { clinic } = await twoDoctors();
    const c = chat(clinic.id);
    await c.send("hi");
    await asService((tx) => tx`update conversations set needs_staff = true`);
    expect(await c.send("hello?")).toEqual([]);
  });
});

describe("stale taps (Review Focus 2)", () => {
  async function toTimes() {
    const { clinic, docs } = await twoDoctors();
    const c = chat(clinic.id);
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${docs[0].id}`);
    const times = lastList(await c.tap("day:2027-01-05"));
    return { clinic, docs, c, times };
  }

  it("says the time was just taken and offers fresh times", async () => {
    const { clinic, c, times } = await toTimes();
    // someone else books the first time first
    const other = chat(clinic.id, "+447700900999");
    await other.tap("menu:book");
    await other.send("Tom Reed");
    await other.tap(times.rows[0].id.replace(/^time:([^:]+):.*$/, "doc:$1"));
    await other.tap("day:2027-01-05");
    await other.tap(times.rows[0].id);
    const out = await c.tap(times.rows[0].id);
    expect(bodies(out)).toContain("Sorry, that time was just taken.");
    expect(lastList(out).rows[0].id).not.toBe(times.rows[0].id);
    expect(await asService((tx) => tx`select count(*)::int as n from appointments`)).toEqual([{ n: 1 }]);
  });

  it("refuses a time that is now in the past", async () => {
    const { clinic, docs } = await twoDoctors();
    let now = NOW;
    const c = chat(clinic.id, undefined, { now: () => now });
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${docs[0].id}`);
    const times = lastList(await c.tap("day:2027-01-04"));
    now = new Date("2027-01-04T18:00:00Z");
    const out = await c.tap(times.rows[0].id);
    expect(bodies(out)).toContain("Sorry, that time has already passed.");
    expect(await asService((tx) => tx`select count(*)::int as n from appointments`)).toEqual([{ n: 0 }]);
  });

  it("gives a fresh day list for a day button from the past", async () => {
    const { c } = await toTimes();
    const out = await c.tap("day:2027-01-01");
    expect(bodies(out)).toContain("no free times that day");
    expect(lastList(out).rows[0].id).toMatch(/^day:2027-01-0[45]$/);
  });
});

describe("big clinics", () => {
  it("pages through 12 doctors without specialties", async () => {
    const { clinic } = await clinicWith(Array.from({ length: 12 }, (_, i) => ({ name: `Dr ${String(i + 1).padStart(2, "0")}`, specialty: null })));
    const c = chat(clinic.id);
    await c.tap("menu:book");
    const p1 = lastList(await c.send("Sara Khan"));
    expect(p1.rows).toHaveLength(10);
    expect(p1.rows.slice(-2).map((r) => r.id)).toEqual(["doc:any", "docpage:2"]);
    const p2 = lastList(await c.tap("docpage:2"));
    expect(p2.rows.map((r) => r.title)).toEqual(["Dr 09", "Dr 10", "Dr 11", "Dr 12", "Any doctor"]);
  });

  it("asks for the specialty first when 12 doctors have specialties", async () => {
    const specs = ["GP", "Dentist", "Physio"];
    const { clinic, docs } = await clinicWith(Array.from({ length: 12 }, (_, i) => ({ name: `Dr ${i}`, specialty: specs[i % 3] })));
    const c = chat(clinic.id);
    await c.tap("menu:book");
    const s = lastList(await c.send("Sara Khan"));
    expect(s.rows.map((r) => r.title)).toEqual(["Dentist", "GP", "Physio", "Any doctor"]);
    const d = lastList(await c.tap("spec:Dentist"));
    expect(d.rows).toHaveLength(5);
    expect(d.rows.at(-1)).toEqual({ id: "doc:any:Dentist", title: "Any Dentist" });
    const days = lastList(await c.tap("doc:any:Dentist"));
    const times = lastList(await c.tap(days.rows[0].id));
    const dentists = new Set(docs.filter((x) => x.specialty === "Dentist").map((x) => x.id));
    for (const r of times.rows.filter((r) => r.id.startsWith("time:"))) {
      expect(dentists.has(r.id.split(":")[1])).toBe(true);
    }
  });
});

describe("small fixes", () => {
  it("says a past time has passed instead of 'just taken'", async () => {
    const { clinic, docs } = await twoDoctors();
    let now = NOW;
    const c = chat(clinic.id, undefined, { now: () => now });
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${docs[0].id}`);
    const times = lastList(await c.tap("day:2027-01-04"));
    now = new Date("2027-01-04T18:00:00Z");
    const out = await c.tap(times.rows[0].id);
    expect(bodies(out)).toContain("Sorry, that time has already passed.");
    expect(bodies(out)).not.toContain("just taken");
  });

  it("an old booking-list time tapped during a reschedule doesn't move the appointment", async () => {
    const { clinic, docs } = await twoDoctors();
    const c = chat(clinic.id);
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${docs[0].id}`);
    const firstTimes = lastList(await c.tap("day:2027-01-05"));
    const booked = await c.tap(firstTimes.rows[0].id);
    const reschedId = lastButtons(booked).buttons[1].id; // appt:resched:<id>
    await c.tap(reschedId); // reschedule now in progress
    const out = await c.tap(firstTimes.rows[3].id); // stale tap from the original booking list
    expect(bodies(out)).toContain("That list is out of date");
    const rows = await asService((tx) => tx`select status from appointments`);
    expect(rows.map((r) => r.status)).toEqual(["booked"]);
  });
});
