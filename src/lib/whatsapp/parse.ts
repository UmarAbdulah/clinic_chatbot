import type { Inbound } from "../bot/types";

export type ParsedMessage = { phoneNumberId: string; from: string; name?: string; waMessageId: string; inbound: Inbound };
export type ParsedStatus = { waMessageId: string; status: string; pricingCategory?: string; billable?: boolean };

type Value = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  statuses?: { id?: string; status?: string; pricing?: { category?: string; billable?: boolean } }[];
};

/** Turns a Meta webhook body into the messages and status updates we care about. */
export function parseWebhook(body: unknown): { messages: ParsedMessage[]; statuses: ParsedStatus[] } {
  const messages: ParsedMessage[] = [];
  const statuses: ParsedStatus[] = [];
  const entries = (body as { entry?: { changes?: { value?: Value }[] }[] })?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      const phoneNumberId = v.metadata?.phone_number_id;
      if (!phoneNumberId) continue;
      for (const m of v.messages ?? []) {
        if (!m?.id || !m?.from) continue;
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        messages.push({ phoneNumberId, from: `+${String(m.from).replace(/^\+/, "")}`, name, waMessageId: m.id, inbound: toInbound(m) });
      }
      for (const s of v.statuses ?? []) {
        if (!s?.id || !s?.status) continue;
        statuses.push({ waMessageId: s.id, status: s.status, pricingCategory: s.pricing?.category, billable: s.pricing?.billable });
      }
    }
  }
  return { messages, statuses };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toInbound(m: Record<string, any>): Inbound {
  if (m.type === "interactive") {
    const id = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id;
    if (typeof id === "string") return { kind: "reply", id };
  }
  if (m.type === "button" && typeof m.button?.payload === "string") return { kind: "reply", id: m.button.payload };
  if (m.type === "text" && typeof m.text?.body === "string") return { kind: "text", text: m.text.body };
  // Images, voice notes, stickers etc. — the bot answers with the menu.
  return { kind: "text", text: "" };
}
