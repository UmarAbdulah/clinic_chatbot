import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createHmac } from "node:crypto";
import { GET, POST } from "@/app/api/whatsapp/webhook/route";
import { asService } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { resetDb, makeClinic, makeDoctor } from "../factories";

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());

const sent: any[] = [];
function stubFetch() {
  sent.length = 0;
  vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ messages: [{ id: `wamid.out${sent.length}` }] }), { status: 200 });
  });
}

const URL_BASE = "https://clinic.test/api/whatsapp/webhook";
const sign = (body: string) => "sha256=" + createHmac("sha256", process.env.META_APP_SECRET!).update(body).digest("hex");

function inbound(message: Record<string, unknown>, phoneNumberId = "PN1") {
  return {
    object: "whatsapp_business_account",
    entry: [{ id: "WABA", changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "447700900000", phone_number_id: phoneNumberId },
      contacts: [{ profile: { name: "Sara" }, wa_id: "447700900123" }],
      messages: [{ from: "447700900123", timestamp: "1799222400", ...message }],
    } }] }],
  };
}

const post = (payload: unknown, signature?: string) => {
  const body = JSON.stringify(payload);
  return POST(new Request(URL_BASE, { method: "POST", body, headers: { "x-hub-signature-256": signature ?? sign(body) } }));
};

async function whatsappClinic() {
  return asService(async (tx) => {
    const clinic = await makeClinic(tx, { channel_mode: "whatsapp", wa_phone_number_id: "PN1", wa_access_token_encrypted: encryptSecret("TOKEN") });
    await makeDoctor(tx, clinic.id);
    return clinic;
  });
}

describe("GET verification", () => {
  it("echoes the challenge for the right token", async () => {
    const res = await GET(new Request(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=${process.env.META_VERIFY_TOKEN}&hub.challenge=12345`));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("12345");
  });

  it("refuses a wrong token", async () => {
    const res = await GET(new Request(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1`));
    expect(res.status).toBe(403);
  });
});

describe("POST messages", () => {
  it("rejects a bad signature", async () => {
    stubFetch();
    await whatsappClinic();
    const res = await post(inbound({ id: "wamid.IN1", type: "text", text: { body: "hi" } }), "sha256=" + "0".repeat(64));
    expect(res.status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("answers 'hi' with the main menu", async () => {
    stubFetch();
    await whatsappClinic();
    const res = await post(inbound({ id: "wamid.IN1", type: "text", text: { body: "hi" } }));
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("447700900123");
    expect(sent[0].interactive.action.buttons.map((b: any) => b.reply.id)).toEqual(["menu:book", "menu:mine", "menu:info"]);
    const rows = await asService((tx) => tx`select direction from messages order by created_at`);
    expect(rows.map((r) => r.direction)).toEqual(["in", "out"]);
  });

  it("handles button and list replies", async () => {
    stubFetch();
    await whatsappClinic();
    await post(inbound({ id: "wamid.IN1", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "menu:book", title: "Book appointment" } } }));
    expect(sent.at(-1).text.body).toBe("What's the patient's full name?");
    await post(inbound({ id: "wamid.IN2", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "back", title: "Main menu" } } }));
    expect(sent.at(-1).interactive.type).toBe("button");
  });

  it("handles template quick-reply buttons", async () => {
    stubFetch();
    await whatsappClinic();
    await post(inbound({ id: "wamid.IN1", type: "button", button: { payload: "menu:info", text: "Clinic info" } }));
    expect(sent.at(-1).interactive.type).toBe("list");
  });

  it("ignores a retried delivery of the same message (Review Focus 4)", async () => {
    stubFetch();
    await whatsappClinic();
    const msg = inbound({ id: "wamid.SAME", type: "text", text: { body: "hi" } });
    await post(msg);
    await post(msg);
    expect(sent).toHaveLength(1);
    const [{ n }] = await asService((tx) => tx`select count(*)::int n from messages where direction = 'in'`);
    expect(n).toBe(1);
  });

  it("ignores messages for an unknown number", async () => {
    stubFetch();
    await whatsappClinic();
    const res = await post(inbound({ id: "wamid.X", type: "text", text: { body: "hi" } }, "UNKNOWN"));
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it("falls back to the menu for unsupported types like images", async () => {
    stubFetch();
    await whatsappClinic();
    await post(inbound({ id: "wamid.IMG", type: "image", image: { id: "media1" } }));
    expect(sent.at(-1).interactive.action.buttons).toHaveLength(3);
  });
});

describe("POST statuses", () => {
  it("records delivery status and pricing", async () => {
    stubFetch();
    await whatsappClinic();
    await post(inbound({ id: "wamid.IN1", type: "text", text: { body: "hi" } }));
    const status = (s: string, billable = true) => ({
      object: "whatsapp_business_account",
      entry: [{ id: "WABA", changes: [{ field: "messages", value: {
        messaging_product: "whatsapp", metadata: { phone_number_id: "PN1" },
        statuses: [{ id: "wamid.out1", status: s, timestamp: "1799222500", recipient_id: "447700900123",
          pricing: { billable, pricing_model: "PMP", category: "service" } }],
      } }] }],
    });
    await post(status("delivered"));
    await post(status("sent")); // late, out-of-order: must not go backwards
    const [m] = await asService((tx) => tx`select status, pricing_category, billable from messages where wa_message_id = 'wamid.out1'`);
    expect(m).toEqual({ status: "delivered", pricing_category: "service", billable: true });
  });
});
