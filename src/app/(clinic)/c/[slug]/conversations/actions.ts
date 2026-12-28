"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClinicMember } from "@/lib/auth";
import { asUser, type Tx } from "@/lib/db";
import { channelFor, deliver } from "@/lib/channels/deliver";
import { REPLY_WINDOW_MS } from "@/lib/dashboard/conversations";
import type { Clinic } from "@/lib/repo/clinics";

export type ReplyResult = { ok: true } | { ok: false; error: "outside_window" | "opted_out" | "not_found" | "invalid" | "send_failed" };

const id = z.uuid();
const text = z.string().trim().min(1).max(1000);

async function contactIn(tx: Tx, clinic: Clinic, contactId: string) {
  const [c] = await tx`select c.id, c.phone, c.opted_out, v.last_inbound_at
    from contacts c join conversations v on v.contact_id = c.id
    where c.id = ${contactId} and c.clinic_id = ${clinic.id}`;
  return c;
}

/** Free-text reply from reception. WhatsApp only allows it within 24 hours of the patient's last message. */
export async function staffReply(slug: string, contactId: string, body: string): Promise<ReplyResult> {
  const { user, clinic } = await requireClinicMember(slug);
  const parsed = text.safeParse(body);
  if (!parsed.success || !id.safeParse(contactId).success) return { ok: false, error: "invalid" };
  let result: ReplyResult;
  try {
    result = await asUser(user.id, async (tx): Promise<ReplyResult> => {
      const c = await contactIn(tx, clinic, contactId);
      if (!c) return { ok: false, error: "not_found" };
      if (c.opted_out) return { ok: false, error: "opted_out" };
      if (!c.last_inbound_at || Date.now() - c.last_inbound_at.getTime() >= REPLY_WINDOW_MS) return { ok: false, error: "outside_window" };
      await deliver(tx, clinic, { id: c.id, phone: c.phone }, [{ kind: "text", body: parsed.data }], channelFor(clinic));
      return { ok: true };
    });
  } catch (e) {
    console.error("staff reply failed", contactId, e);
    return { ok: false, error: "send_failed" };
  }
  revalidatePath(`/c/${slug}`, "layout");
  return result;
}

/** Hands the chat back to the booking assistant. */
export async function resolveHandoff(slug: string, contactId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!id.safeParse(contactId).success) return { ok: false, error: "Conversation not found" };
  const res = await asUser(user.id, (tx) => tx`update conversations set needs_staff = false, state = '{"step":"idle"}'::jsonb, updated_at = now()
    where clinic_id = ${clinic.id} and contact_id = ${contactId}`);
  revalidatePath(`/c/${slug}`, "layout");
  return res.count ? { ok: true } : { ok: false, error: "Conversation not found" };
}
