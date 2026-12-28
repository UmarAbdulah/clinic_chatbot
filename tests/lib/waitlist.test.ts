import { describe, it, expect, beforeEach } from "vitest";
import "@/lib/wire";
import { asService } from "@/lib/db";
import { bookAppointment, cancelAppointment } from "@/lib/booking";
import { claimOffer, expireOffers, joinWaitlist } from "@/lib/waitlist";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient } from "../factories";
import { chat, bodies, lastButtons } from "../bot/helpers";

beforeEach(resetDb);

const NOW = new Date("2027-01-04T08:00:00Z");
const SLOT = new Date("2027-01-05T10:00:00Z"); // tomorrow 10:00

async function world(waiters = 3, waiterOverrides: Record<string, unknown>[] = []) {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx);
    const doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    const owner = await makePatient(tx, (await makeContact(tx, clinic.id, { phone: "+447700900100" })).id, { name: "Owner" });
    const r = await bookAppointment(tx, {
      clinicId: clinic.id, doctorId: doctor.id, patientId: owner.id, startsAt: SLOT, source: "whatsapp", sendWhatsapp: true, now: NOW,
    });
    if (!r.ok) throw new Error("setup");
    const waiting = [];
    for (let i = 0; i < waiters; i++) {
      const contact = await makeContact(tx, clinic.id, { phone: `+4477009002${String(i).padStart(2, "0")}`, ...(waiterOverrides[i] ?? {}) });
      const patient = await makePatient(tx, contact.id, { name: `Waiter ${i}` });
      await joinWaitlist(tx, { clinicId: clinic.id, patientId: patient.id, doctorId: doctor.id, preferredDate: null });
      waiting.push({ contact, patient });
    }
    return { clinic, doctor, apptId: r.appointmentId, waiting };
  });
}

const cancel = (w: any, now = NOW) =>
  asService((tx) => cancelAppointment(tx, { appointmentId: w.apptId, by: "patient", now }));
const offers = () => asService((tx) => tx`select * from slot_offers`);
const apptCount = () => asService(async (tx) => (await tx`select count(*)::int n from appointments where status in ('booked','confirmed')`)[0].n);

describe("offers", () => {
  it("offers a freed slot to every matching waiter", async () => {
    const w = await world(3);
    const { pending } = await cancel(w);
    expect(pending).toHaveLength(3);
    const [o] = await offers();
    expect(pending[0].out).toEqual({
      kind: "template", purpose: "waitlist_offer", params: ["Dr Anita Sharma", "Tue 5 Jan", "10:00 am"],
      buttons: [{ id: `offer:yes:${o.id}`, title: "YES, book it" }],
    });
  });

  it("does not offer a slot starting within the cutoff", async () => {
    const w = await world(3);
    const { pending } = await cancel(w, new Date("2027-01-05T09:30:00Z"));
    expect(pending).toHaveLength(0);
    expect(await offers()).toHaveLength(0);
  });

  it("leaves out opted-out waiters (Review Focus 5)", async () => {
    const w = await world(3, [{}, { opted_out: true }, {}]);
    const { pending } = await cancel(w);
    expect(pending.map((p) => p.contactId)).not.toContain(w.waiting[1].contact.id);
    expect(pending).toHaveLength(2);
  });

  it("caps recipients at the clinic maximum (10)", async () => {
    const w = await world(12);
    const { pending } = await cancel(w);
    expect(pending).toHaveLength(10);
    expect(pending.map((p) => p.contactId)).not.toContain(w.waiting[11].contact.id);
  });

  it("skips waiters for another day", async () => {
    const w = await world(1);
    await asService((tx) => tx`update waitlist_entries set preferred_date = '2027-01-06'`);
    expect((await cancel(w)).pending).toHaveLength(0);
  });
});

describe("claiming (Review Focus 4)", () => {
  it("gives the slot to exactly one of two simultaneous YES taps", async () => {
    const w = await world(2);
    await cancel(w);
    const [o] = await offers();
    const results = await Promise.all(w.waiting.map((x) => claimOffer(o.id, x.contact.id, NOW)));
    expect(results.map((r) => r.status).sort()).toEqual(["booked", "taken"]);
    expect(await apptCount()).toBe(1);
  });

  it("answers the winner's second tap without a second booking", async () => {
    const w = await world(1);
    await cancel(w);
    const [o] = await offers();
    expect((await claimOffer(o.id, w.waiting[0].contact.id, NOW)).status).toBe("booked");
    expect((await claimOffer(o.id, w.waiting[0].contact.id, NOW)).status).toBe("already_yours");
    expect(await apptCount()).toBe(1);
    const [e] = await asService((tx) => tx`select status from waitlist_entries`);
    expect(e.status).toBe("fulfilled");
  });

  it("refuses someone who wasn't offered the slot", async () => {
    const w = await world(1);
    await cancel(w);
    const [o] = await offers();
    const stranger = await asService(async (tx) => makeContact(tx, w.clinic.id));
    expect((await claimOffer(o.id, stranger.id, NOW)).status).toBe("not_recipient");
  });

  it("expires offers at the cutoff", async () => {
    const w = await world(1);
    await cancel(w);
    const [o] = await offers();
    expect(await expireOffers(new Date("2027-01-05T09:00:00Z"))).toBe(1);
    expect((await claimOffer(o.id, w.waiting[0].contact.id, new Date("2027-01-05T09:00:00Z"))).status).toBe("expired");
  });
});

describe("in the chat", () => {
  it("joins the waitlist from the no-times screen", async () => {
    const { clinic, doctor } = await asService(async (tx) => {
      const clinic = await makeClinic(tx);
      const doctor = await makeDoctor(tx, clinic.id, { hours: [] });
      await makeDoctor(tx, clinic.id);
      return { clinic, doctor };
    });
    const c = chat(clinic.id);
    await c.tap("menu:book");
    await c.send("Sara Khan");
    await c.tap(`doc:${doctor.id}`);
    expect(bodies(await c.tap("wl:join"))).toContain("You're on the waitlist");
    const [e] = await asService((tx) => tx`select doctor_id, status from waitlist_entries`);
    expect(e).toEqual({ doctor_id: doctor.id, status: "waiting" });
  });

  it("books from the offer button and tells a late tapper it's gone", async () => {
    const w = await world(2);
    await cancel(w);
    const [o] = await offers();
    const first = await chat(w.clinic.id, w.waiting[0].contact.phone).tap(`offer:yes:${o.id}`);
    expect(bodies(first)).toContain("✅ Booked: Waiter 0 with Dr Anita Sharma");
    expect(lastButtons(first).buttons.map((b) => b.title)).toEqual(["Cancel", "Reschedule"]);
    const late = await chat(w.clinic.id, w.waiting[1].contact.phone).tap(`offer:yes:${o.id}`);
    expect(bodies(late)).toBe("Sorry, this slot has been taken. You're still on the waitlist.");
    const again = await chat(w.clinic.id, w.waiting[0].contact.phone).tap(`offer:yes:${o.id}`);
    expect(bodies(again)).toBe("You're already booked for this time.");
  });
});

describe("specialty waitlist", () => {
  it("only offers 'Any Dentist' waiters slots with a dentist", async () => {
    const w = await world(0);
    const waiter = await asService(async (tx) => {
      const contact = await makeContact(tx, w.clinic.id, { phone: "+447700900400" });
      const patient = await makePatient(tx, contact.id, { name: "Wants Dentist" });
      await joinWaitlist(tx, { clinicId: w.clinic.id, patientId: patient.id, doctorId: null, preferredDate: null, specialty: "Dentist" });
      return contact;
    });
    // the freed slot belongs to a GP
    expect((await cancel(w)).pending.map((p) => p.contactId)).not.toContain(waiter.id);
  });
});

describe("review fixes: offers", () => {
  it("a waiter can't claim two offers with one waitlist entry", async () => {
    const w = await world(1);
    await cancel(w);
    // a second slot frees up the same day
    const second = await asService(async (tx) => {
      const owner2 = await makePatient(tx, (await makeContact(tx, w.clinic.id)).id, { name: "Owner2" });
      const r = await bookAppointment(tx, { clinicId: w.clinic.id, doctorId: w.doctor.id, patientId: owner2.id,
        startsAt: new Date("2027-01-05T11:00:00Z"), source: "whatsapp", sendWhatsapp: true, now: NOW });
      if (!r.ok) throw new Error("setup");
      return r.appointmentId;
    });
    await asService((tx) => cancelAppointment(tx, { appointmentId: second, by: "patient", now: NOW }));
    const os = await asService((tx) => tx`select id from slot_offers order by starts_at`);
    expect(os).toHaveLength(2);
    expect((await claimOffer(os[0].id, w.waiting[0].contact.id, NOW)).status).toBe("booked");
    expect((await claimOffer(os[1].id, w.waiting[0].contact.id, NOW)).status).toBe("expired");
    const [{ n }] = await asService((tx) => tx`select count(*)::int n from appointments where source = 'waitlist'`);
    expect(n).toBe(1);
  });

  it("a deleted patient's old offer can't be claimed", async () => {
    const w = await world(1);
    await cancel(w);
    const [o] = await offers();
    await asService(async (tx) => {
      await makePatient(tx, w.waiting[0].contact.id, { name: "Sibling" }); // keeps the contact alive
      await tx`update patients set deleted = true where id = ${w.waiting[0].patient.id}`;
    });
    expect((await claimOffer(o.id, w.waiting[0].contact.id, NOW)).status).toBe("expired");
  });

  it("an opted-out waiter's old offer can't be claimed", async () => {
    const w = await world(1);
    await cancel(w);
    const [o] = await offers();
    await asService((tx) => tx`update contacts set opted_out = true where id = ${w.waiting[0].contact.id}`);
    expect((await claimOffer(o.id, w.waiting[0].contact.id, NOW)).status).toBe("expired");
  });

  it("records an offer as sent only after it was actually delivered", async () => {
    const w = await world(1);
    const { pending } = await cancel(w);
    const before = await asService((tx) => tx`select sent_at from slot_offer_recipients`);
    expect(before[0].sent_at).toBeNull();
    const { deliverPending } = await import("@/lib/channels/deliver");
    await deliverPending(pending); // simulator clinic
    const after = await asService((tx) => tx`select sent_at from slot_offer_recipients`);
    expect(after[0].sent_at).not.toBeNull();
  });
});
