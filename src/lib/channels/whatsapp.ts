import type { Outbound } from "../bot/types";
import type { Channel, TemplateRef } from "./types";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION ?? "v23.0";

export class WhatsAppError extends Error {
  constructor(public status: number, public code: number | undefined, message: string) {
    super(`WhatsApp API error ${status}${code ? ` (code ${code})` : ""}: ${message}`);
    this.name = "WhatsAppError";
  }
}

/** Builds the Cloud API JSON for one outbound message. */
export function toPayload(to: string, out: Outbound, template?: TemplateRef): Record<string, unknown> {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/^\+/, "") };
  switch (out.kind) {
    case "text":
      return { ...base, type: "text", text: { preview_url: false, body: out.body } };
    case "buttons":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: out.body },
          action: { buttons: out.buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title } })) },
        },
      };
    case "list":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: out.body },
          action: { button: out.buttonText, sections: [{ title: "Options", rows: out.rows }] },
        },
      };
    case "template": {
      if (!template) throw new Error(`No approved WhatsApp template for "${out.purpose}"`);
      return {
        ...base,
        type: "template",
        template: {
          name: template.name,
          language: { code: template.language },
          components: [
            { type: "body", parameters: out.params.map((t) => ({ type: "text", text: t })) },
            ...out.buttons.map((b, i) => ({
              type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: b.id }],
            })),
          ],
        },
      };
    }
  }
}

export function whatsappChannel(cfg: { phoneNumberId: string; token: string }): Channel {
  return {
    kind: "whatsapp",
    async send(to, out, meta) {
      const payload = toPayload(to, out, meta?.template);
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
      if (!res.ok || !json.messages?.[0]?.id) {
        throw new WhatsAppError(res.status, json.error?.code, json.error?.message ?? "Unexpected response");
      }
      return { messageId: json.messages[0].id };
    },
  };
}
