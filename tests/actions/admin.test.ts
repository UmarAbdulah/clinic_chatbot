import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { asService } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { clinicOverview } from "@/lib/dashboard/admin";
import {
  connectWhatsApp, createClinic, sendTestMessage, setChannelMode, setTemplate, upsertRate,
} from "@/app/(admin)/admin/actions";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeContact, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  inviteByEmail: async (email: string) => {
    const { asService } = await import("@/lib/db");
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
    await expect(createClinic({ name: "X", slug: "x", country: "GB", ownerEmail: "a@b.co" })).rejects.toThrow();
    await expect(connectWhatsApp(clinic.id, creds)).rejects.toThrow();
    await expect(sendTestMessage(clinic.id, "+447700900123")).rejects.toThrow();
    await expect(setTemplate(clinic.id, "reminder", "x", true)).rejects.toThrow();
    await expect(setChannelMode(clinic.id, "whatsapp")).rejects.toThrow();
    await expect(upsertRate("GB", "utility", 1, "2027-01-01")).rejects.toThrow();
    expect((await row()).wa_phone_number_id).toBeNull();
  });

  it("creates a South African clinic with its timezone and invites the owner", async () => {
    const r = await createClinic({ name: "Cape Smiles", slug: "cape-smiles", country: "ZA", ownerEmail: "Boss@Cape.test" });
    expect(r).toMatchObject({ ok: true });
    const c = await row((r as { id: string }).id);
    expect([c.country, c.timezone, c.channel_mode]).toEqual(["ZA", "Africa/Johannesburg", "simulator"]);
    expect(c.info).toHaveProperty("opening_hours");
    const [m] = await q((tx) => tx`select u.email, m.role from clinic_members m join auth.users u on u.id = m.user_id where m.clinic_id = ${c.id}`);
    expect({ ...m }).toEqual({ email: "boss@cape.test", role: "owner" });
  });

  it("refuses a web address that is taken or malformed", async () => {
    expect(await createClinic({ name: "Two", slug: "sunrise", country: "GB", ownerEmail: "a@b.co" })).toMatchObject({ ok: false, error: expect.stringMatching(/taken/i) });
    expect(await createClinic({ name: "Two", slug: "Bad Slug!", country: "GB", ownerEmail: "a@b.co" })).toMatchObject({ ok: false });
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

  it("sends a test message through WhatsApp even while still in demo mode", async () => {
    const fetch = vi.fn(async () => Response.json({ messages: [{ id: "wamid.TEST" }] }));
    vi.stubGlobal("fetch", fetch);
    await connectWhatsApp(clinic.id, creds);
    expect(await sendTestMessage(clinic.id, "07700 900123")).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledOnce();
    const [m] = await q((tx) => tx`select channel, wa_message_id from messages`);
    expect({ ...m }).toEqual({ channel: "whatsapp", wa_message_id: "wamid.TEST" });
  });

  it("explains Meta's refusal of a test message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: 131047, message: "Re-engagement message" } }, { status: 400 })));
    await connectWhatsApp(clinic.id, creds);
    expect(await sendTestMessage(clinic.id, "+447700900123")).toMatchObject({ ok: false, error: expect.stringMatching(/24 hours|message this number/i) });
  });

  it("saves a new message rate", async () => {
    expect(await upsertRate("GB", "utility", 0.03, "2027-03-01")).toEqual({ ok: true });
    expect(await upsertRate("GB", "utility", 0.031, "2027-03-01")).toEqual({ ok: true });
    const rows = await q((tx) => tx`select usd_per_message::float8 as usd from message_rates`);
    expect(rows.map((r: any) => r.usd)).toEqual([0.031]);
    expect(await upsertRate("GB", "utility", -1, "2027-03-01")).toMatchObject({ ok: false });
  });

  it("overview counts this month's messages and appointments per clinic", async () => {
    const now = new Date("2027-01-10T12:00:00Z");
    await q(async (tx) => {
      const c = await makeContact(tx, clinic.id);
      await tx`insert into messages (clinic_id, contact_id, direction, channel, type, status, pricing_category, billable, created_at)
        values (${clinic.id}, ${c.id}, 'out', 'whatsapp', 'template', 'delivered', 'utility', true, ${now})`;
    });
    const [o] = await q((tx) => clinicOverview(tx, now));
    expect(o).toMatchObject({ name: "Sunrise Clinic", messages: 1, appointments: 0 });
  });
});
