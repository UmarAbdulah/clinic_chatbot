import { describe, it, expect, beforeEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { freeSlotsFor } from "@/lib/booking";
import { getClinic } from "@/lib/repo/clinics";
import {
  addTimeOff, inviteStaff, removeStaff, setDoctorHours, updateBotSettings, updateClinicProfile, upsertDoctor,
} from "@/app/(clinic)/c/[slug]/settings/actions";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeDoctor, makeContact, makePatient, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Supabase's invite email is external: stand in for it by creating the account.
vi.mock("@/lib/supabase/admin", () => ({
  inviteByEmail: async (email: string) => {
    const { asService } = await import("@/lib/db");
    const [u] = await asService((tx) => tx`insert into auth.users (email) values (${email}) returning id`);
    return u.id;
  },
}));

let clinic: any, doctor: any, owner: any, staff: any;
const NOW = new Date("2027-01-04T08:00:00Z");

beforeEach(async () => {
  await resetDb();
  await asService(async (tx) => {
    clinic = await makeClinic(tx, { slug: "sunrise" });
    doctor = await makeDoctor(tx, clinic.id);
    owner = await makeUser(tx, "owner@sunrise.test");
    staff = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, owner.id, clinic.id, "owner");
    await makeMember(tx, staff.id, clinic.id, "staff");
  });
  loginAs(owner);
});

const q = <T = any>(fn: Parameters<typeof asService>[0]) => asService(fn) as Promise<T>;
const bot = { reminderHours: [48, 3], cutoffMinutes: 90, maxRecipients: 5, horizonDays: 21, retentionDays: 180, openingHours: "Mon–Sat", parking: "", fees: "£50", website: "" };
const slots = () => q<any[]>(async (tx) =>
  (await freeSlotsFor(tx, await getClinic(tx, clinic.id), { id: doctor.id }, "2027-01-05", NOW)).map((s) => s.at.toISOString().slice(11, 16)));
const members = async () => (await q((tx) => tx`select u.email, m.role from clinic_members m join auth.users u on u.id = m.user_id
  where m.clinic_id = ${clinic.id} order by u.email`)).map((r: any) => `${r.email}:${r.role}`);

describe("one level of access", () => {
  it("lets every member of the clinic change settings and the team", async () => {
    loginAs(staff);
    for (const r of [
      await inviteStaff("sunrise", "new@sunrise.test"),
      await updateBotSettings("sunrise", bot),
      await updateClinicProfile("sunrise", { name: "X", address: "", phone: "" }),
      await upsertDoctor("sunrise", { name: "Dr X", specialty: "", slotMinutes: 15, active: true }),
      await setDoctorHours("sunrise", doctor.id, []),
      await removeStaff("sunrise", owner.id),
    ]) {
      expect(r).toMatchObject({ ok: true });
    }
    expect(await members()).toEqual(["new@sunrise.test:staff", "staff@sunrise.test:staff"]);
  });
});

describe("clinic settings", () => {
  it("saves reminders, waitlist and clinic info, and audits it", async () => {
    expect(await updateBotSettings("sunrise", bot)).toEqual({ ok: true });
    const c: any = await q((tx) => getClinic(tx, clinic.id));
    expect(c).toMatchObject({
      reminder_offsets_minutes: [2880, 180], waitlist_offer_cutoff_minutes: 90, waitlist_max_recipients: 5,
      booking_horizon_days: 21, message_retention_days: 180,
    });
    expect(c.info).toMatchObject({ opening_hours: "Mon–Sat", fees: "£50", address: "1 High Street, London" });
    const [log] = await q((tx) => tx`select action, user_id from audit_log`);
    expect({ ...log }).toEqual({ action: "update_settings", user_id: owner.id });
  });

  it.each([
    [{ reminderHours: [0.1] }], [{ reminderHours: [200] }], [{ cutoffMinutes: 2000 }], [{ maxRecipients: 0 }], [{ maxRecipients: 51 }],
  ])("rejects %j", async (bad) => {
    expect(await updateBotSettings("sunrise", { ...bot, ...bad })).toMatchObject({ ok: false });
    const c: any = await q((tx) => getClinic(tx, clinic.id));
    expect(c.reminder_offsets_minutes).toEqual([1440, 120]);
  });

  it("updates the address patients see", async () => {
    await updateClinicProfile("sunrise", { name: "Sunrise", address: "2 New Road", phone: "020 1" });
    const c: any = await q((tx) => getClinic(tx, clinic.id));
    expect([c.name, c.address, c.info.address, c.info.phone]).toEqual(["Sunrise", "2 New Road", "2 New Road", "020 1"]);
  });
});

describe("doctors", () => {
  it("saved hours change the times offered", async () => {
    expect(await setDoctorHours("sunrise", doctor.id, [{ weekday: 2, start: "10:00", end: "10:30" }, { weekday: 2, start: "14:00", end: "14:15" }])).toEqual({ ok: true });
    expect(await slots()).toEqual(["10:00", "10:15", "14:00"]);
  });

  it("rejects hours that end before they start or overlap", async () => {
    expect(await setDoctorHours("sunrise", doctor.id, [{ weekday: 2, start: "12:00", end: "09:00" }])).toMatchObject({ ok: false });
    expect(await setDoctorHours("sunrise", doctor.id, [{ weekday: 2, start: "09:00", end: "12:00" }, { weekday: 2, start: "11:00", end: "13:00" }])).toMatchObject({ ok: false });
    expect((await slots()).length).toBe(32);
  });

  it("adds a doctor", async () => {
    expect(await upsertDoctor("sunrise", { name: "Dr New", specialty: "Dentist", slotMinutes: 30, active: true })).toEqual({ ok: true });
    const rows = await q((tx) => tx`select name from doctors where clinic_id = ${clinic.id}`);
    expect(rows).toHaveLength(2);
  });

  it("time off blocks slots and warns about bookings already in it", async () => {
    await q(async (tx) => {
      const c = await makeContact(tx, clinic.id);
      const p = await makePatient(tx, c.id);
      await tx`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source)
        values (${clinic.id}, ${doctor.id}, ${p.id}, '2027-01-05T10:00:00Z', '2027-01-05T10:15:00Z', 'staff')`;
    });
    const r = await addTimeOff("sunrise", doctor.id, { from: "2027-01-05T09:00", to: "2027-01-05T16:00", reason: "Training" });
    expect(r).toMatchObject({ ok: true, warning: expect.stringMatching(/1 appointment/) });
    expect(await slots()).toEqual(["16:00", "16:15", "16:30", "16:45"]);
  });

  it("never touches another clinic's doctor", async () => {
    const other: any = await q(async (tx) => makeDoctor(tx, (await makeClinic(tx)).id));
    expect(await setDoctorHours("sunrise", other.id, [])).toMatchObject({ ok: false });
    expect(await upsertDoctor("sunrise", { id: other.id, name: "Hijacked", specialty: "", slotMinutes: 15, active: false })).toMatchObject({ ok: false });
    const [d] = await q((tx) => tx`select active, (select count(*)::int from doctor_hours where doctor_id = doctors.id) as hours from doctors where id = ${other.id}`);
    expect({ ...d }).toEqual({ active: true, hours: 5 });
  });
});

describe("staff", () => {
  it("invites a new person and can remove them", async () => {
    expect(await inviteStaff("sunrise", "New@Sunrise.test")).toEqual({ ok: true });
    expect(await members()).toContain("new@sunrise.test:staff");
    const [u] = await q((tx) => tx`select id from auth.users where email = 'new@sunrise.test'`);
    expect(await removeStaff("sunrise", u.id)).toEqual({ ok: true });
    expect(await members()).not.toContain("new@sunrise.test:staff");
  });

  it("adds someone who already has an account without a second invite", async () => {
    await q((tx) => makeUser(tx, "locum@elsewhere.test"));
    expect(await inviteStaff("sunrise", "locum@elsewhere.test")).toEqual({ ok: true });
    expect(await members()).toContain("locum@elsewhere.test:staff");
  });

  it("will not add a FloeAI admin account to the team", async () => {
    await q(async (tx) => {
      const a = await makeUser(tx, "admin@floeai.dev");
      await tx`insert into platform_admins (user_id) values (${a.id})`;
    });
    expect(await inviteStaff("sunrise", "admin@floeai.dev")).toMatchObject({ ok: false, error: expect.stringMatching(/FloeAI/) });
    expect(await members()).not.toContain("admin@floeai.dev:staff");
  });

  it("does not let anyone remove themselves", async () => {
    expect(await removeStaff("sunrise", owner.id)).toMatchObject({ ok: false });
    expect(await members()).toContain("owner@sunrise.test:owner");
  });
});
