import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { asService, asUser } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { clinicOverview } from "@/lib/dashboard/admin";
import {
  connectWhatsApp, createClinic, sendTestMessage, setChannelMode, setTemplate, upsertRate,
} from "@/app/(admin)/admin/actions";
import { findMembership } from "@/lib/auth";
import { GET as simulatorGet } from "@/app/api/simulator/route";
import { GET as exportGet } from "@/app/(clinic)/c/[slug]/patients/[id]/export/route";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeContact, makePatient, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  inviteByEmail: async (email: string) => {
    const { asService } = await import("@/lib/db");
    if (email.startsWith("bounce")) throw new Error("mail refused");
    const [u] = await asService((tx) => tx`insert into auth.users (email) values (${email}) returning id`);
    return u.id;
  },
}));

let admin: any, owner: any, clinic: any;

beforeEach(async () => {
  await resetDb();
  await asService(async (tx) => {
    admin = await makeUser(tx, "admin@floeai.dev");
    await tx`insert into platform_admins (user_id) values (${admin.id})`;
    clinic = await makeClinic(tx, { slug: "sunrise" });
    owner = await makeUser(tx, "owner@sunrise.test");
    await makeMember(tx, owner.id, clinic.id, "owner");
  });
  loginAs(admin);
});
afterEach(() => vi.unstubAllGlobals());

const q = <T = any>(fn: Parameters<typeof asService>[0]) => asService(fn) as Promise<T>;
const row = async (id = clinic.id) => (await q((tx) => tx`select * from clinics where id = ${id}`))[0];
const creds = { phoneNumberId: "1234567890", wabaId: "999", token: "EAAG-secret-token" };

describe("admin actions", () => {
  it("are closed to everyone else, including clinic owners", async () => {
    loginAs(owner);
    await expect(createClinic({ name: "X", slug: "x", ownerEmail: "a@b.co" })).rejects.toThrow();
    await expect(connectWhatsApp(clinic.id, creds)).rejects.toThrow();
    await expect(sendTestMessage(clinic.id, "+447700900123")).rejects.toThrow();
    await expect(setTemplate(clinic.id, "reminder", "x", true)).rejects.toThrow();
    await expect(setChannelMode(clinic.id, "whatsapp")).rejects.toThrow();
    await expect(upsertRate("utility", 1, "2027-01-01")).rejects.toThrow();
    expect((await row()).wa_phone_number_id).toBeNull();
  });

  it("creates a UK clinic on London time and invites the owner", async () => {
    const r = await createClinic({ name: "Leeds Smiles", slug: "leeds-smiles", ownerEmail: "Boss@Leeds.test" });
    expect(r).toMatchObject({ ok: true });
    const c = await row((r as { id: string }).id);
    expect([c.country, c.timezone, c.channel_mode]).toEqual(["GB", "Europe/London", "simulator"]);
    expect(c.info).toHaveProperty("opening_hours");
    const [m] = await q((tx) => tx`select u.email, m.role from clinic_members m join auth.users u on u.id = m.user_id where m.clinic_id = ${c.id}`);
    expect({ ...m }).toEqual({ email: "boss@leeds.test", role: "owner" });
  });

  it("refuses a web address that is taken or malformed", async () => {
    expect(await createClinic({ name: "Two", slug: "sunrise", ownerEmail: "a@b.co" })).toMatchObject({ ok: false, error: expect.stringMatching(/taken/i) });
    expect(await createClinic({ name: "Two", slug: "Bad Slug!", ownerEmail: "a@b.co" })).toMatchObject({ ok: false });
  });

  it("stores the WhatsApp token encrypted and clears the disconnected flag", async () => {
    await q((tx) => tx`update clinics set wa_token_invalid = true`);
    expect(await connectWhatsApp(clinic.id, creds)).toEqual({ ok: true });
    const c = await row();
    expect(c.wa_access_token_encrypted).not.toContain(creds.token);
    expect(decryptSecret(c.wa_access_token_encrypted)).toBe(creds.token);
    expect([c.wa_phone_number_id, c.wa_business_account_id, c.wa_token_invalid]).toEqual(["1234567890", "999", false]);
  });

  it("goes live only with a number and all three templates approved", async () => {
    const noNumber = await setChannelMode(clinic.id, "whatsapp");
    expect(noNumber).toMatchObject({ ok: false, error: expect.stringMatching(/number/i) });
    await connectWhatsApp(clinic.id, creds);
    await setTemplate(clinic.id, "reminder", "appointment_reminder", true);
    const missing = await setChannelMode(clinic.id, "whatsapp");
    expect(missing).toMatchObject({ ok: false, error: expect.stringContaining("waitlist_offer") });
    expect((missing as { error: string }).error).toContain("staff_booking_confirm");
    await setTemplate(clinic.id, "waitlist_offer", "waitlist_slot_open", true);
    await setTemplate(clinic.id, "staff_booking_confirm", "booking_confirmation", true);
    expect(await setChannelMode(clinic.id, "whatsapp")).toEqual({ ok: true });
    expect((await row()).channel_mode).toBe("whatsapp");
    expect(await setChannelMode(clinic.id, "simulator")).toEqual({ ok: true });
  });

  it("sends a test message through WhatsApp even before the clinic is live", async () => {
    const fetch = vi.fn(async () => Response.json({ messages: [{ id: "wamid.TEST" }] }));
    vi.stubGlobal("fetch", fetch);
    await connectWhatsApp(clinic.id, creds);
    expect(await sendTestMessage(clinic.id, "07700 900123")).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledOnce();
    // It must not leave anything in the clinic's patient records.
    expect(await q((tx) => tx`select 1 from contacts`)).toHaveLength(0);
    expect(await q((tx) => tx`select 1 from messages`)).toHaveLength(0);
    const [log] = await q((tx) => tx`select user_id, target from audit_log where target = 'test_message'`);
    expect({ ...log }).toEqual({ user_id: admin.id, target: "test_message" });
  });

  it("explains Meta's refusal of a test message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: 131047, message: "Re-engagement message" } }, { status: 400 })));
    await connectWhatsApp(clinic.id, creds);
    expect(await sendTestMessage(clinic.id, "+447700900123")).toMatchObject({ ok: false, error: expect.stringMatching(/24 hours|message this number/i) });
  });

  it("sends no test message to a number that opted out, and notes a rejected token", async () => {
    const fetch = vi.fn(async () => Response.json({ error: { code: 190, message: "bad token" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    await connectWhatsApp(clinic.id, creds);
    await q((tx) => makeContact(tx, clinic.id, { phone: "+447700900555", opted_out: true }));
    expect(await sendTestMessage(clinic.id, "+447700900555")).toMatchObject({ ok: false });
    expect(fetch).not.toHaveBeenCalled();
    expect(await sendTestMessage(clinic.id, "+447700900123")).toMatchObject({ ok: false });
    expect((await row()).wa_token_invalid).toBe(true);
  });

  it("cannot open a clinic's dashboard, simulator or patient export", async () => {
    const patient = await q(async (tx) => makePatient(tx, (await makeContact(tx, clinic.id)).id));
    expect(await findMembership(admin, "sunrise")).toBeNull();
    expect(await findMembership(owner, "sunrise")).not.toBeNull();
    expect((await simulatorGet(new Request("http://x/api/simulator?slug=sunrise&phone=%2B447700900123"))).status).toBe(404);
    const res = await exportGet(new Request("http://x"), { params: Promise.resolve({ slug: "sunrise", id: patient.id }) });
    expect(res.status).toBe(404);
  });

  it("will not make a FloeAI admin account a clinic's login", async () => {
    expect(await createClinic({ name: "Mine", slug: "mine", ownerEmail: "Admin@floeai.dev" })).toMatchObject({ ok: false, error: expect.stringMatching(/admin account/i) });
    expect(await q((tx) => tx`select 1 from clinics where slug = 'mine'`)).toHaveLength(0);
  });

  it("creates nothing if the invitation cannot be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createClinic({ name: "Nope", slug: "nope", ownerEmail: "bounce@x.test" })).toMatchObject({ ok: false });
    expect(await q((tx) => tx`select 1 from clinics where slug = 'nope'`)).toHaveLength(0);
  });

  it("saves a new message rate", async () => {
    expect(await upsertRate("utility", 0.03, "2027-03-01")).toEqual({ ok: true });
    expect(await upsertRate("utility", 0.031, "2027-03-01")).toEqual({ ok: true });
    const rows = await q((tx) => tx`select usd_per_message::float8 as usd from message_rates`);
    expect(rows.map((r: any) => r.usd)).toEqual([0.031]);
    expect(await upsertRate("utility", -1, "2027-03-01")).toMatchObject({ ok: false });
  });

  it("overview counts this month's messages and appointments per clinic", async () => {
    const now = new Date("2027-01-10T12:00:00Z");
    await q(async (tx) => {
      const c = await makeContact(tx, clinic.id);
      await tx`insert into messages (clinic_id, contact_id, direction, channel, type, status, pricing_category, billable, created_at)
        values (${clinic.id}, ${c.id}, 'out', 'whatsapp', 'template', 'delivered', 'utility', true, ${now})`;
    });
    const [o] = await asUser(admin.id, (tx) => clinicOverview(tx, now));
    expect(o).toMatchObject({ name: "Sunrise Clinic", messages: 1, appointments: 0 });
  });
});
