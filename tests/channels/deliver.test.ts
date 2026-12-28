import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { getClinic } from "@/lib/repo/clinics";
import { channelFor, deliver, recordInbound, TemplateMissingError } from "@/lib/channels/deliver";
import { text, mainMenu } from "@/lib/bot/ui";
import { resetDb, makeClinic, makeContact } from "../factories";

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());

let fetchCalls = 0;
function stubFetch(status = 200, json: unknown = { messages: [{ id: `wamid.${Math.random()}` }] }) {
  fetchCalls = 0;
  vi.stubGlobal("fetch", async () => {
    fetchCalls++;
    return new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json" } });
  });
}

async function world(mode: "simulator" | "whatsapp") {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx, {
      channel_mode: mode, wa_phone_number_id: mode === "whatsapp" ? `PN${Math.random()}` : null,
      wa_access_token_encrypted: mode === "whatsapp" ? encryptSecret("TOKEN") : null,
    });
    const contact = await makeContact(tx, clinic.id);
    return { clinic, contact };
  });
}

describe("deliver", () => {
  it("records one outbound message per send (simulator, no network)", async () => {
    stubFetch();
    const w = await world("simulator");
    await asService(async (tx) => deliver(tx, await getClinic(tx, w.clinic.id), w.contact, [text("a"), mainMenu("X")], channelFor(await getClinic(tx, w.clinic.id))));
    const rows = await asService((tx) => tx`select direction, channel, type, wa_message_id from messages order by created_at`);
    expect(rows.map((r) => [r.direction, r.channel, r.type])).toEqual([["out", "simulator", "text"], ["out", "simulator", "buttons"]]);
    expect(rows.every((r) => r.wa_message_id.startsWith("sim_"))).toBe(true);
    expect(fetchCalls).toBe(0);
  });

  it("sends through WhatsApp in whatsapp mode", async () => {
    stubFetch();
    const w = await world("whatsapp");
    await asService(async (tx) => {
      const clinic = await getClinic(tx, w.clinic.id);
      await deliver(tx, clinic, w.contact, [text("hi")], channelFor(clinic));
    });
    expect(fetchCalls).toBe(1);
    const [m] = await asService((tx) => tx`select channel, wa_message_id from messages`);
    expect(m.channel).toBe("whatsapp");
    expect(m.wa_message_id).toMatch(/^wamid\./);
  });

  it("refuses a template that isn't approved for the clinic", async () => {
    stubFetch();
    const w = await world("whatsapp");
    const tpl = { kind: "template" as const, purpose: "reminder" as const, params: [], buttons: [] };
    await expect(
      asService(async (tx) => {
        const clinic = await getClinic(tx, w.clinic.id);
        await deliver(tx, clinic, w.contact, [tpl], channelFor(clinic));
      }),
    ).rejects.toBeInstanceOf(TemplateMissingError);
    expect(fetchCalls).toBe(0);
  });

  it("uses the approved template name and language", async () => {
    let body: any;
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ messages: [{ id: "wamid.T" }] }), { status: 200 });
    });
    const w = await world("whatsapp");
    await asService((tx) => tx`insert into wa_templates (clinic_id, purpose, name, language, approved)
      values (${w.clinic.id}, 'reminder', 'appointment_reminder', 'en_GB', true)`);
    await asService(async (tx) => {
      const clinic = await getClinic(tx, w.clinic.id);
      await deliver(tx, clinic, w.contact, [{ kind: "template", purpose: "reminder", params: ["a"], buttons: [] }], channelFor(clinic));
    });
    expect(body.template).toMatchObject({ name: "appointment_reminder", language: { code: "en_GB" } });
  });

  it("flags the clinic when Meta says the token is invalid (code 190)", async () => {
    stubFetch(401, { error: { message: "Invalid OAuth access token", code: 190 } });
    const w = await world("whatsapp");
    await expect(
      asService(async (tx) => {
        const clinic = await getClinic(tx, w.clinic.id);
        await deliver(tx, clinic, w.contact, [text("hi")], channelFor(clinic));
      }),
    ).rejects.toThrow();
    const [c] = await asService((tx) => tx`select wa_token_invalid from clinics where id = ${w.clinic.id}`);
    expect(c.wa_token_invalid).toBe(true);
  });
});

describe("recordInbound", () => {
  it("records a message id once and reports duplicates", async () => {
    const w = await world("whatsapp");
    const rec = () => asService((tx) => recordInbound(tx, w.clinic.id, w.contact.id, "wamid.IN1", { kind: "text", text: "hi" }, "whatsapp"));
    expect(await rec()).toBe(true);
    expect(await rec()).toBe(false);
    const rows = await asService((tx) => tx`select direction from messages`);
    expect(rows).toEqual([{ direction: "in" }]);
  });
});
