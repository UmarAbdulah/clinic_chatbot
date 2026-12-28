import { describe, it, expect, beforeEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { bookAppointment } from "@/lib/booking";
import type { Outbound } from "@/lib/bot/types";
import { GET, POST } from "@/app/api/simulator/route";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));

const PHONE = "+447700900123";
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "00:00", end: "23:45" }));

let clinic: any, doctor: any, member: any, outsider: any;

beforeEach(async () => {
  await resetDb();
  await asService(async (tx) => {
    clinic = await makeClinic(tx, { slug: "sunrise" });
    doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma", hours: EVERY_DAY });
    member = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, member.id, clinic.id, "staff");
    outsider = await makeUser(tx, "other@elsewhere.test");
    const other = await makeClinic(tx);
    await makeMember(tx, outsider.id, other.id, "owner");
  });
  loginAs(member);
});

const post = (body: object) =>
  POST(new Request("http://test/api/simulator", { method: "POST", body: JSON.stringify(body) }));
const say = async (text: string, phone = PHONE) => {
  const res = await post({ slug: "sunrise", phone, inbound: { kind: "text", text } });
  expect(res.status).toBe(200);
  return (await res.json()).outbounds as Outbound[];
};
const tap = async (id: string) => {
  const res = await post({ slug: "sunrise", phone: PHONE, inbound: { kind: "reply", id } });
  expect(res.status).toBe(200);
  return (await res.json()).outbounds as Outbound[];
};
const ids = (outs: Outbound[]) =>
  outs.flatMap((o) => (o.kind === "buttons" ? o.buttons.map((b) => b.id) : o.kind === "list" ? o.rows.map((r) => r.id) : []));

describe("/api/simulator", () => {
  it("gives a non-member 404 json and runs nothing", async () => {
    loginAs(outsider);
    const res = await post({ slug: "sunrise", phone: PHONE, inbound: { kind: "text", text: "hi" } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
    const [{ n }] = await asService((tx) => tx`select count(*)::int as n from messages`);
    expect(n).toBe(0);
  });

  it("gives an anonymous visitor 401", async () => {
    loginAs(null);
    const res = await GET(new Request(`http://test/api/simulator?slug=sunrise&phone=${encodeURIComponent(PHONE)}`));
    expect(res.status).toBe(401);
  });

  it("answers hi with the menu and keeps a history", async () => {
    const outs = await say("hi");
    expect(ids(outs)).toContain("menu:book");
    const res = await GET(new Request(`http://test/api/simulator?slug=sunrise&phone=${encodeURIComponent(PHONE)}`));
    const { messages } = await res.json();
    expect(messages.map((m: any) => m.direction)).toEqual(["in", ...outs.map(() => "out")]);
  });

  it("books all the way through, as a simulator appointment", async () => {
    await say("hi");
    await tap("menu:book");
    let outs = await say("Sara Khan");
    for (const prefix of ["day:", "time:"]) {
      const next = ids(outs).find((i) => i.startsWith(prefix))!;
      expect(next, `expected a ${prefix} option in ${JSON.stringify(outs)}`).toBeTruthy();
      outs = await tap(next);
    }
    const rows = await asService((tx) => tx`select source, doctor_id from appointments`);
    expect(rows.map((r) => ({ ...r }))).toEqual([{ source: "simulator", doctor_id: doctor.id }]);
  });

  it("run reminders sends the reminder template for a booking a few hours ahead", async () => {
    await say("hi");
    await bookFor(PHONE, 3);
    const res = await post({ slug: "sunrise", action: "run_reminders" });
    const json = await res.json();
    expect(json.sent).toBe(1);
    expect(json.outbounds).toEqual([{ phone: PHONE, out: expect.objectContaining({ kind: "template", purpose: "reminder" }) }]);
  });

  it("run reminders never touches a real patient's reminders", async () => {
    const real = "+447700900999";
    await asService(async (tx) => {
      const c = await makeContact(tx, clinic.id, { phone: real });
      await makePatient(tx, c.id);
    });
    await bookFor(real, 3);
    // Make it due right now: the cron job would send it, the demo button must not.
    await asService((tx) => tx`update reminders set send_at = now() - interval '1 minute' where status = 'pending'`);
    const res = await post({ slug: "sunrise", action: "run_reminders" });
    expect((await res.json()).sent).toBe(0);
    const [r] = await asService((tx) => tx`select status from reminders where offset_minutes = 120`);
    expect(r.status).toBe("pending");
  });

  it("refuses to act as a real patient's number", async () => {
    await asService((tx) => makeContact(tx, clinic.id, { phone: "+447700900999" }));
    const res = await post({ slug: "sunrise", phone: "07700 900999", inbound: { kind: "text", text: "hi" } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/real patient/i);
    const get = await GET(new Request("http://test/api/simulator?slug=sunrise&phone=07700900999"));
    expect(get.status).toBe(400);
  });

  it("reset chat clears the history and the bot's memory", async () => {
    await say("hi");
    await tap("menu:book");
    const res = await post({ slug: "sunrise", phone: PHONE, action: "reset" });
    expect(res.status).toBe(200);
    const [{ n }] = await asService((tx) => tx`select count(*)::int as n from messages`);
    expect(n).toBe(0);
    const [conv] = await asService((tx) => tx`select state from conversations`);
    expect(conv.state).toEqual({ step: "idle" });
  });

  it("rejects a malformed body", async () => {
    expect((await post({ slug: "sunrise", phone: "nope", inbound: { kind: "text", text: "hi" } })).status).toBe(400);
    expect((await post({ nonsense: true })).status).toBe(400);
  });
});

/** Books the phone's first patient a slot about `hoursAhead` hours from now. */
async function bookFor(phone: string, hoursAhead: number) {
  await asService(async (tx) => {
    let [p] = await tx`select p.id from patients p join contacts c on c.id = p.contact_id where c.phone = ${phone}`;
    if (!p) {
      const [c] = await tx`select id from contacts where phone = ${phone}`;
      p = await makePatient(tx, c.id);
    }
    const [{ at }] = await tx`select to_timestamp(ceil(extract(epoch from now() + make_interval(hours => ${hoursAhead})) / 900) * 900) as at`;
    // 23:45–00:00 is outside the test doctor's hours; skip past it if we land there.
    for (const startsAt of [at, new Date(at.getTime() + 30 * 60_000)]) {
      const r = await bookAppointment(tx, {
        clinicId: clinic.id, doctorId: doctor.id, patientId: p.id, startsAt, source: "simulator", sendWhatsapp: true, now: new Date(),
      });
      if (r.ok) return;
    }
    throw new Error("could not book a test slot");
  });
}
