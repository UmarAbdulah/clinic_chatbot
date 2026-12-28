import { describe, it, expect, beforeEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { getClinic } from "@/lib/repo/clinics";
import { daySchedule, todayStats } from "@/lib/dashboard/schedule";
import {
  freeTimes, markStatus, staffBook, staffCancel, staffReschedule,
} from "@/app/(clinic)/c/[slug]/actions";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const NOW = new Date("2027-01-04T08:00:00Z"); // Monday 08:00 London
const AT = "2027-01-06T10:00:00.000Z"; // Wednesday 10:00
const LATER = "2027-01-06T11:00:00.000Z";

let clinic: any, doctor: any, staff: any, outsider: any;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await resetDb();
  await asService(async (tx) => {
    clinic = await makeClinic(tx, { slug: "sunrise" });
    doctor = await makeDoctor(tx, clinic.id, { name: "Dr Anita Sharma" });
    staff = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, staff.id, clinic.id, "staff");
    outsider = await makeUser(tx, "x@elsewhere.test");
  });
  loginAs(staff);
});

const input = (over: object = {}) => ({
  phone: "07700 900123", patientName: "Sara Khan", relation: "self" as const,
  doctorId: doctor.id, startsAt: AT, sendWhatsapp: true, ...over,
});
const q = <T = any>(fn: Parameters<typeof asService>[0]) => asService(fn) as Promise<T>;
const counts = () => q((tx) => tx`select
  (select count(*)::int from appointments where status in ('booked','confirmed')) as active,
  (select count(*)::int from reminders where status = 'pending') as reminders,
  (select count(*)::int from messages where direction = 'out' and type = 'template') as templates,
  (select count(*)::int from contacts) as contacts`).then((r: any) => ({ ...r[0] }));

describe("staffBook", () => {
  it("stores a local number in international form, records consent and sends one confirmation", async () => {
    expect(await staffBook("sunrise", input())).toEqual({ ok: true });
    const [c] = await q((tx) => tx`select phone, wa_consent, wa_consent_source from contacts`);
    expect({ ...c }).toEqual({ phone: "+447700900123", wa_consent: true, wa_consent_source: "staff_ticked" });
    expect(await counts()).toEqual({ active: 1, reminders: 2, templates: 1, contacts: 1 });
    const [m] = await q((tx) => tx`select body from messages where type = 'template'`);
    expect(m.body).toMatchObject({ purpose: "staff_booking_confirm", params: ["Sara Khan", "Dr Anita Sharma", "Wed 6 Jan", "10:00 am"] });
    const [log] = await q((tx) => tx`select action, user_id from audit_log`);
    expect({ ...log }).toEqual({ action: "staff_booking", user_id: staff.id });
  });

  it("sends nothing and records no consent when the box is not ticked", async () => {
    expect(await staffBook("sunrise", input({ sendWhatsapp: false }))).toEqual({ ok: true });
    expect(await counts()).toEqual({ active: 1, reminders: 0, templates: 0, contacts: 1 });
    const [c] = await q((tx) => tx`select wa_consent from contacts`);
    expect(c.wa_consent).toBe(false);
  });

  it("never messages a number that opted out, and says so", async () => {
    await q((tx) => makeContact(tx, clinic.id, { phone: "+447700900123", opted_out: true }));
    const r = await staffBook("sunrise", input());
    expect(r).toMatchObject({ ok: true, warning: expect.stringMatching(/opted out/i) });
    expect(await counts()).toEqual({ active: 1, reminders: 0, templates: 0, contacts: 1 });
  });

  it("reuses the same family member rather than adding them twice", async () => {
    await staffBook("sunrise", input());
    await staffBook("sunrise", input({ patientName: "  sara khan ", startsAt: LATER }));
    const [{ n }] = await q((tx) => tx`select count(*)::int as n from patients`);
    expect(n).toBe(1);
  });

  it("reports a taken slot and leaves no half-made patient behind", async () => {
    await staffBook("sunrise", input());
    const r = await staffBook("sunrise", input({ phone: "07700 900456", patientName: "Tom Ellis" }));
    expect(r).toEqual({ ok: false, error: "That time was just taken" });
    expect((await counts()).contacts).toBe(1);
  });

  it("explains bad input instead of failing", async () => {
    expect(await staffBook("sunrise", input({ phone: "hello" }))).toMatchObject({ ok: false, error: expect.stringMatching(/phone/i) });
    expect(await staffBook("sunrise", input({ patientName: "  " }))).toMatchObject({ ok: false, error: expect.stringMatching(/name/i) });
  });

  it("warns when the clinic is live but has no approved confirmation template", async () => {
    await q((tx) => tx`update clinics set channel_mode = 'whatsapp'`);
    const r = await staffBook("sunrise", input());
    expect(r).toMatchObject({ ok: true, warning: expect.stringMatching(/could not be sent/i) });
    expect((await counts()).active).toBe(1);
  });

  it("throws for someone who does not work at the clinic", async () => {
    loginAs(outsider);
    await expect(staffBook("sunrise", input())).rejects.toThrow();
    expect((await counts()).active).toBe(0);
  });
});

describe("appointment actions", () => {
  async function booked(over: object = {}) {
    await staffBook("sunrise", input(over));
    const [a] = await q((tx) => tx`select id from appointments order by created_at desc limit 1`);
    return a.id as string;
  }

  it("marks arrived and no-show", async () => {
    const id = await booked();
    expect(await markStatus("sunrise", id, "completed")).toEqual({ ok: true });
    expect(await markStatus("sunrise", id, "no_show")).toEqual({ ok: true });
    const [a] = await q((tx) => tx`select status from appointments`);
    expect(a.status).toBe("no_show");
  });

  it("cancel frees the slot and offers it to the waitlist", async () => {
    const id = await booked();
    await q(async (tx) => {
      const c = await makeContact(tx, clinic.id, { phone: "+447700900777" });
      const p = await makePatient(tx, c.id);
      await tx`insert into waitlist_entries (clinic_id, patient_id) values (${clinic.id}, ${p.id})`;
    });
    expect(await staffCancel("sunrise", id)).toEqual({ ok: true });
    const [a] = await q((tx) => tx`select status, cancelled_by from appointments`);
    expect({ ...a }).toEqual({ status: "cancelled", cancelled_by: "staff" });
    const offers = await q((tx) => tx`select 1 from messages where body->>'purpose' = 'waitlist_offer'`);
    expect(offers).toHaveLength(1);
  });

  it("reschedule moves the booking and confirms the new time", async () => {
    const id = await booked();
    expect(await staffReschedule("sunrise", id, doctor.id, LATER)).toEqual({ ok: true });
    const rows = await q((tx) => tx`select starts_at, status, cancelled_by from appointments order by starts_at`);
    expect(rows.map((r: any) => [r.starts_at.toISOString(), r.status, r.cancelled_by])).toEqual([
      [AT, "cancelled", "staff"], [LATER, "booked", null],
    ]);
    expect((await counts()).templates).toBe(2);
  });

  it("can't touch another clinic's appointment", async () => {
    const id = await q(async (tx) => {
      const other = await makeClinic(tx);
      await makeMember(tx, staff.id, other.id, "staff"); // even as a member of both
      const d = await makeDoctor(tx, other.id);
      const c = await makeContact(tx, other.id);
      const p = await makePatient(tx, c.id);
      const [a] = await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source)
        values (${other.id}, ${d.id}, ${p.id}, ${AT}, ${LATER}, 'staff') returning id`;
      return a.id as string;
    });
    expect(await staffCancel("sunrise", id as string)).toMatchObject({ ok: false });
    expect(await markStatus("sunrise", id as string, "no_show")).toMatchObject({ ok: false });
    expect(await staffReschedule("sunrise", id as string, doctor.id, LATER)).toMatchObject({ ok: false });
    const [a] = await q((tx) => tx`select status from appointments where id = ${id as string}`);
    expect(a.status).toBe("booked");
  });

  it("lists free times for a doctor, leaving out booked ones", async () => {
    await booked();
    const times = await freeTimes("sunrise", doctor.id, "2027-01-06");
    expect(times.map((t) => t.at)).not.toContain(AT);
    expect(times[0]).toEqual({ at: "2027-01-06T09:00:00.000Z", label: "9:00 am" });
  });
});

describe("today", () => {
  it("counts today's patients, confirmed share, open slots and waitlist", async () => {
    await staffBook("sunrise", input({ startsAt: "2027-01-04T10:00:00.000Z" }));
    await staffBook("sunrise", input({ startsAt: "2027-01-04T11:00:00.000Z", patientName: "Ali Khan", relation: "child" }));
    const [a] = await q((tx) => tx`select id from appointments order by starts_at limit 1`);
    await markStatus("sunrise", a.id, "confirmed");
    await q((tx) => tx`insert into waitlist_entries (clinic_id, patient_id) select clinic_id, id from patients limit 1`);
    const [stats, rows] = await q(async (tx) => {
      const c = await getClinic(tx, clinic.id);
      return [await todayStats(tx, c, NOW), await daySchedule(tx, c, "2027-01-04")] as const;
    }) as any;
    // 09:00–17:00 in 15-minute slots is 32; 08:00 now + 15 min buffer keeps them all; 2 are booked.
    expect(stats).toEqual({ patients: 2, confirmedPct: 50, openSlots: 30, waitlist: 1 });
    expect(rows.map((r: any) => [r.patient, r.doctor, r.status])).toEqual([
      ["Sara Khan", "Dr Anita Sharma", "confirmed"], ["Ali Khan", "Dr Anita Sharma", "booked"],
    ]);
  });
});
