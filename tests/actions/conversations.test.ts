import { describe, it, expect, beforeEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { listConversations, needsReplyCount } from "@/lib/dashboard/conversations";
import { resolveHandoff, staffReply } from "@/app/(clinic)/c/[slug]/conversations/actions";
import { chat } from "../bot/helpers";
import type { Inbound } from "@/lib/bot/types";
import { getClinic } from "@/lib/repo/clinics";
import { processInbound } from "@/lib/whatsapp/process";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeDoctor, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const NOW = new Date("2027-01-04T08:00:00Z");
let clinic: any, staff: any, contactId: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await resetDb();
  await asService(async (tx) => {
    clinic = await makeClinic(tx, { slug: "sunrise" });
    await makeDoctor(tx, clinic.id);
    staff = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, staff.id, clinic.id, "staff");
  });
  await chat(clinic.id).tap("menu:staff");
  [{ id: contactId }] = await q((tx) => tx`select id from contacts`);
  loginAs(staff);
});

const q = <T = any>(fn: Parameters<typeof asService>[0]) => asService(fn) as Promise<T>;
const sentTexts = async () =>
  (await q((tx) => tx`select body->>'body' as body from messages where direction = 'out' and type = 'text' order by created_at`))
    .map((m: any) => m.body);

describe("staffReply", () => {
  it("delivers free text inside the 24 hour window", async () => {
    expect(await staffReply("sunrise", contactId, "  We can see you at 3. ")).toEqual({ ok: true });
    expect((await sentTexts()).at(-1)).toBe("We can see you at 3.");
  });

  it("refuses after 25 hours", async () => {
    vi.setSystemTime(new Date(NOW.getTime() + 25 * 3600_000));
    const before = await sentTexts();
    expect(await staffReply("sunrise", contactId, "hello")).toEqual({ ok: false, error: "outside_window" });
    expect(await sentTexts()).toEqual(before);
  });

  it("refuses to message someone who opted out", async () => {
    await q((tx) => tx`update contacts set opted_out = true`);
    expect(await staffReply("sunrise", contactId, "hello")).toEqual({ ok: false, error: "opted_out" });
  });

  it("refuses a contact from another clinic", async () => {
    const other = await q((tx) => makeClinic(tx));
    await chat((other as any).id, "+447700900555").send("hi");
    const [c] = await q((tx) => tx`select id from contacts where clinic_id = ${(other as any).id}`);
    expect(await staffReply("sunrise", c.id, "hello")).toEqual({ ok: false, error: "not_found" });
  });
});

describe("handoff", () => {
  it("the bot stays quiet until staff mark it resolved", async () => {
    const patient = chat(clinic.id);
    expect(await patient.send("menu")).toEqual([]);
    expect(await q((tx) => needsReplyCount(tx, clinic.id))).toBe(1);
    expect(await resolveHandoff("sunrise", contactId)).toEqual({ ok: true });
    expect((await patient.send("menu")).length).toBeGreaterThan(0);
    expect(await q((tx) => needsReplyCount(tx, clinic.id))).toBe(0);
  });

  it("lists newest conversations first and can show only those needing a reply", async () => {
    const incoming = async (phone: string, inbound: Inbound) => {
      const c = await q((tx) => getClinic(tx, clinic.id));
      await processInbound(c as any, { from: phone, waMessageId: null, inbound }, NOW, "whatsapp");
    };
    await incoming("+447700900123", { kind: "reply", id: "menu:staff" });
    await incoming("+447700900555", { kind: "text", text: "hi" });
    const all: any[] = await q((tx) => listConversations(tx, clinic.id, false));
    expect(all.map((c) => c.phone)).toEqual(["+447700900555", "+447700900123"]);
    const waiting: any[] = await q((tx) => listConversations(tx, clinic.id, true));
    expect(waiting.map((c) => c.phone)).toEqual(["+447700900123"]);
  });
});
