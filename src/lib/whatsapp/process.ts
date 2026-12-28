import "../wire";
import { asService } from "../db";
import { handleInboundWithPending } from "../bot/engine";
import { channelFor, deliver, deliverPending, recordInbound } from "../channels/deliver";
import { getClinicByPhoneNumberId } from "../repo/clinics";
import { upsertContactOnInbound } from "../repo/contacts";
import type { ParsedMessage, ParsedStatus } from "./parse";
import type { Clinic } from "../repo/clinics";
import type { Inbound, Outbound } from "../bot/types";

/**
 * One inbound message: dedupe, run the bot, then send replies and any queued offers.
 * WhatsApp and the simulator both go through here, so the demo behaves like the real thing.
 * Returns null if this message id was already handled.
 */
export async function processInbound(
  clinic: Clinic,
  m: { from: string; name?: string; waMessageId: string | null; inbound: Inbound },
  now: Date,
  channel: "whatsapp" | "simulator",
): Promise<{ replies: Outbound[]; contactId: string } | null> {
  const handled = await asService(async (tx) => {
    const contact = await upsertContactOnInbound(tx, clinic.id, m.from, m.name, channel === "simulator", now);
    if (!(await recordInbound(tx, clinic.id, contact.id, m.waMessageId, m.inbound, channel))) return null;
    const r = await handleInboundWithPending(tx, { clinic, phone: m.from, displayName: m.name, channel, now }, m.inbound);
    return { contact, ...r };
  });
  if (!handled) return null;
  if (handled.replies.length) {
    await asService((tx) => deliver(tx, clinic, handled.contact, handled.replies, channelFor(clinic)));
  }
  if (handled.pending.length) await deliverPending(handled.pending);
  return { replies: handled.replies, contactId: handled.contactId };
}

export async function processMessage(m: ParsedMessage, now: Date): Promise<void> {
  const clinic = await asService((tx) => getClinicByPhoneNumberId(tx, m.phoneNumberId));
  if (clinic) await processInbound(clinic, m, now, "whatsapp");
}

const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

/** Delivery receipts. Status only moves forward (Meta can send them out of order). */
export async function processStatus(s: ParsedStatus): Promise<void> {
  if (!RANK[s.status]) return;
  await asService(async (tx) => {
    await tx`update messages set
        status = case
          when coalesce(case status when 'sent' then 1 when 'delivered' then 2 when 'read' then 3 when 'failed' then 4 end, 0)
               < ${RANK[s.status]} then ${s.status}
          else status end,
        pricing_category = coalesce(${s.pricingCategory ?? null}, pricing_category),
        billable = coalesce(${s.billable ?? null}::boolean, billable)
      where wa_message_id = ${s.waMessageId} and direction = 'out'`;
  });
}
