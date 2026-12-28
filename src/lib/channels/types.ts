import type { Outbound } from "../bot/types";

/** Delivers one message to a phone number. WhatsApp Cloud API or the built-in simulator. */
export interface Channel {
  kind: "whatsapp" | "simulator";
  send(to: string, out: Outbound): Promise<{ messageId: string }>;
}
