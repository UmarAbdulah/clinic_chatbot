import { listConversations } from "@/lib/dashboard/conversations";
import { ago, lastLine, replyWindow } from "@/lib/dashboard/inbox-view";
import { asUser } from "@/lib/db";
import type { Chat } from "./chat-list";

/** The chat list, shared by the inbox and an open chat. */
export async function loadChats(userId: string, clinicId: string): Promise<Chat[]> {
  const rows = await asUser(userId, (tx) => listConversations(tx, clinicId, false));
  const now = new Date();
  return rows.map((c) => {
    const w = replyWindow(c.last_inbound_at, now);
    return {
      id: c.contact_id, name: c.name ?? c.phone, phone: c.phone, line: lastLine(c.last_direction, c.last_body), ago: ago(c.last_at, now),
      waiting: c.needs_staff, fraction: w.fraction, urgent: w.urgent, window: w.label,
    };
  });
}
