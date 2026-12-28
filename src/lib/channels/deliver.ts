import { randomUUID } from "node:crypto";
import { asService, sql, type Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import type { Inbound, Outbound, TemplatePurpose } from "../bot/types";
import type { PendingSend } from "../booking";
import { decryptSecret } from "../crypto";
import type { Channel, TemplateRef } from "./types";
import { simulatorChannel } from "./simulator";
import { whatsappChannel, WhatsAppError } from "./whatsapp";

export class TemplateMissingError extends Error {
  constructor(public purpose: TemplatePurpose) {
    super(`No approved WhatsApp template for "${purpose}"`);
    this.name = "TemplateMissingError";
  }
}

/** The channel a clinic currently uses. Simulator mode never touches the network. */
export function channelFor(clinic: Clinic): Channel {
  if (clinic.channel_mode !== "whatsapp") return simulatorChannel;
  if (!clinic.wa_phone_number_id || !clinic.wa_access_token_encrypted) {
    throw new Error(`Clinic ${clinic.slug} is in WhatsApp mode but has no number or token`);
  }
  return whatsappChannel({ phoneNumberId: clinic.wa_phone_number_id, token: decryptSecret(clinic.wa_access_token_encrypted) });
}

async function templateFor(tx: Tx, clinicId: string, purpose: TemplatePurpose): Promise<TemplateRef | null> {
  const [t] = await tx`select name, language from wa_templates where clinic_id = ${clinicId} and purpose = ${purpose} and approved`;
  return t ? { name: t.name, language: t.language } : null;
}

/** Sends messages in order and records each one. */
export async function deliver(
  tx: Tx, clinic: Clinic, contact: { id: string; phone: string }, outs: Outbound[], channel: Channel,
): Promise<void> {
  // Demo numbers never go out over WhatsApp, even once the clinic is live.
  const [who] = await tx`select is_simulator from contacts where id = ${contact.id}`;
  if (who?.is_simulator) channel = simulatorChannel;
  for (const out of outs) {
    let template: TemplateRef | undefined;
    if (out.kind === "template" && channel.kind === "whatsapp") {
      template = (await templateFor(tx, clinic.id, out.purpose)) ?? undefined;
      if (!template) throw new TemplateMissingError(out.purpose);
    }
    let messageId: string;
    try {
      ({ messageId } = await channel.send(contact.phone, out, { template }));
    } catch (e) {
      if (e instanceof WhatsAppError && e.code === 190) {
        // Outside the transaction so the flag survives the rollback.
        await sql()`update clinics set wa_token_invalid = true where id = ${clinic.id}`;
      }
      throw e;
    }
    await tx`insert into messages (clinic_id, contact_id, direction, channel, wa_message_id, type, body, status)
      values (${clinic.id}, ${contact.id}, 'out', ${channel.kind}, ${messageId}, ${out.kind}, ${tx.json(out as never)}, 'sent')`;
  }
}

/** Records an inbound message. Returns false if this message id was already seen (Meta retries). */
export async function recordInbound(
  tx: Tx, clinicId: string, contactId: string, waMessageId: string | null, inbound: Inbound, channel: "whatsapp" | "simulator",
): Promise<boolean> {
  const id = waMessageId ?? `sim_in_${randomUUID()}`;
  const res = await tx`insert into messages (clinic_id, contact_id, direction, channel, wa_message_id, type, body)
    values (${clinicId}, ${contactId}, 'in', ${channel}, ${id}, ${inbound.kind}, ${tx.json(inbound as never)})
    on conflict (wa_message_id) where wa_message_id is not null do nothing`;
  return res.count > 0;
}

/** Sends messages queued during a transaction (e.g. waitlist offers), each in its own transaction. */
export async function deliverPending(pending: PendingSend[]): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const p of pending) {
    try {
      await asService(async (tx) => {
        const [clinic] = await tx<Clinic[]>`select * from clinics where id = ${p.clinicId}`;
        const [contact] = await tx`select id, phone, opted_out from contacts where id = ${p.contactId}`;
        if (!clinic || !contact || contact.opted_out) return;
        await deliver(tx, clinic, contact as { id: string; phone: string }, [p.out as Outbound], channelFor(clinic));
        if (p.offerId) {
          await tx`update slot_offer_recipients set sent_at = now() where offer_id = ${p.offerId} and contact_id = ${p.contactId}`;
        }
        sent++;
      });
    } catch (e) {
      failed++;
      console.error("deliverPending failed", p.contactId, e);
    }
  }
  return { sent, failed };
}
