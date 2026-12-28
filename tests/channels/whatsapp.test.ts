import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { whatsappChannel, WhatsAppError } from "@/lib/channels/whatsapp";
import { buttons, list, text } from "@/lib/bot/ui";

const calls: { url: string; body: any; auth: string }[] = [];
let reply: { status: number; json: unknown } = { status: 200, json: { messages: [{ id: "wamid.ABC" }] } };

beforeEach(() => {
  calls.length = 0;
  reply = { status: 200, json: { messages: [{ id: "wamid.ABC" }] } };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization });
    return new Response(JSON.stringify(reply.json), { status: reply.status, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const ch = whatsappChannel({ phoneNumberId: "PNID", token: "TOKEN" });

describe("WhatsApp Cloud API payloads", () => {
  it("sends plain text", async () => {
    expect(await ch.send("+447700900123", text("Hello"))).toEqual({ messageId: "wamid.ABC" });
    expect(calls[0].url).toBe("https://graph.facebook.com/v23.0/PNID/messages");
    expect(calls[0].auth).toBe("Bearer TOKEN");
    expect(calls[0].body).toEqual({
      messaging_product: "whatsapp", recipient_type: "individual", to: "447700900123",
      type: "text", text: { preview_url: false, body: "Hello" },
    });
  });

  it("sends reply buttons", async () => {
    await ch.send("+447700900123", buttons("Pick", [{ id: "a", title: "A" }, { id: "b", title: "B" }]));
    expect(calls[0].body.interactive).toEqual({
      type: "button",
      body: { text: "Pick" },
      action: { buttons: [{ type: "reply", reply: { id: "a", title: "A" } }, { type: "reply", reply: { id: "b", title: "B" } }] },
    });
  });

  it("sends a list", async () => {
    await ch.send("+447700900123", list("Choose a day", "Days", [{ id: "day:2027-01-05", title: "Tomorrow", description: "Tue" }]));
    expect(calls[0].body.interactive).toEqual({
      type: "list",
      body: { text: "Choose a day" },
      action: { button: "Days", sections: [{ title: "Options", rows: [{ id: "day:2027-01-05", title: "Tomorrow", description: "Tue" }] }] },
    });
  });

  it("sends an approved template with body params and quick-reply payloads", async () => {
    await ch.send(
      "+447700900123",
      { kind: "template", purpose: "reminder", params: ["Sara", "Dr A", "Tue 5 Jan", "10:00 am"], buttons: [{ id: "rem:confirm:x", title: "Confirm" }, { id: "rem:cancel:x", title: "Cancel" }] },
      { template: { name: "appointment_reminder", language: "en_GB" } },
    );
    expect(calls[0].body.type).toBe("template");
    expect(calls[0].body.template).toEqual({
      name: "appointment_reminder",
      language: { code: "en_GB" },
      components: [
        { type: "body", parameters: ["Sara", "Dr A", "Tue 5 Jan", "10:00 am"].map((t) => ({ type: "text", text: t })) },
        { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: "rem:confirm:x" }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: "rem:cancel:x" }] },
      ],
    });
  });

  it("refuses a template without template details", async () => {
    await expect(ch.send("+447700900123", { kind: "template", purpose: "reminder", params: [], buttons: [] })).rejects.toThrow();
  });

  it("throws a WhatsAppError with Meta's code on failure", async () => {
    reply = { status: 401, json: { error: { message: "Invalid OAuth access token", code: 190 } } };
    const err = await ch.send("+447700900123", text("x")).catch((e) => e);
    expect(err).toBeInstanceOf(WhatsAppError);
    expect(err).toMatchObject({ status: 401, code: 190 });
  });
});
