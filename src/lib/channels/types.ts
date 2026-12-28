import type { Outbound } from "../bot/types";

export type TemplateRef = { name: string; language: string };

/** Delivers one message to a phone number. WhatsApp Cloud API or the built-in simulator. */
export interface Channel {
  kind: "whatsapp" | "simulator";
  /** `meta.template` is required for template messages on WhatsApp (resolved by deliver()). */
  send(to: string, out: Outbound, meta?: { template?: TemplateRef }): Promise<{ messageId: string }>;
}
