import type { Tx } from "../db";
import type { ViewMessage } from "@/components/chat/message-list";

export type ConversationSummary = {
  contact_id: string;
  phone: string;
  name: string | null;
  needs_staff: boolean;
  last_at: Date;
  last_direction: "in" | "out";
  last_body: ViewMessage["body"];
  last_inbound_at: Date | null;
};

/** Who to show at the top of a thread: patient names on the number, else the WhatsApp profile name. */
export async function listConversations(tx: Tx, clinicId: string, onlyNeedsReply: boolean): Promise<ConversationSummary[]> {
  return tx<ConversationSummary[]>`
    select c.id as contact_id, c.phone,
      coalesce((select string_agg(p.name, ', ' order by p.created_at) from patients p where p.contact_id = c.id and not p.deleted), c.display_name) as name,
      v.needs_staff, v.last_inbound_at, m.last_at, m.last_direction, m.last_body
    from conversations v
    join contacts c on c.id = v.contact_id
    join lateral (select created_at as last_at, direction as last_direction, body as last_body
      from messages where contact_id = c.id order by created_at desc limit 1) m on true
    where v.clinic_id = ${clinicId} and c.phone not like 'deleted:%' and (not ${onlyNeedsReply} or v.needs_staff)
    order by m.last_at desc
    limit 100`;
}

export async function needsReplyCount(tx: Tx, clinicId: string): Promise<number> {
  const [r] = await tx`select count(*)::int as n from conversations where clinic_id = ${clinicId} and needs_staff`;
  return r.n;
}

export async function thread(tx: Tx, clinicId: string, contactId: string) {
  const [contact] = await tx`
    select c.id, c.phone, c.opted_out, v.needs_staff, v.last_inbound_at,
      (select p.id from patients p where p.contact_id = c.id and not p.deleted order by p.created_at limit 1) as patient_id,
      coalesce((select string_agg(p.name, ', ' order by p.created_at) from patients p where p.contact_id = c.id and not p.deleted), c.display_name) as name
    from contacts c join conversations v on v.contact_id = c.id
    where c.id = ${contactId} and c.clinic_id = ${clinicId}`;
  if (!contact) return null;
  const messages = await tx<ViewMessage[]>`
    select * from (select id, direction, body, created_at from messages
      where clinic_id = ${clinicId} and contact_id = ${contactId} order by created_at desc limit 200) m
    order by created_at`;
  return { contact, messages: [...messages] };
}

export const REPLY_WINDOW_MS = 24 * 3600_000;
