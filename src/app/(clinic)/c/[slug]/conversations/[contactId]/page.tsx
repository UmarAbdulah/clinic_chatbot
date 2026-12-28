import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { REPLY_WINDOW_MS, thread } from "@/lib/dashboard/conversations";
import { AutoRefresh } from "@/components/auto-refresh";
import { MessageList } from "@/components/chat/message-list";
import { ReplyBox } from "./reply-box";

export default async function ThreadPage({ params }: PageProps<"/c/[slug]/conversations/[contactId]">) {
  const { slug, contactId } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) notFound();
  const data = await asUser(user.id, (tx) => thread(tx, clinic.id, contactId));
  if (!data) notFound();
  const { contact, messages } = data;
  const last = contact.last_inbound_at as Date | null;
  const blocked = contact.opted_out ? "opted_out" : !last || new Date().getTime() - last.getTime() >= REPLY_WINDOW_MS ? "outside_window" : null;

  return (
    <div className="max-w-xl space-y-3">
      <AutoRefresh />
      <Link href={`/c/${slug}/conversations`} className="text-sm text-muted-foreground underline">← Conversations</Link>
      <h1 className="text-xl font-semibold">{contact.name ?? "New contact"}</h1>
      <p className="text-sm text-muted-foreground">{contact.phone}</p>
      {/* Column-reverse keeps the newest message in view. */}
      <div className="flex max-h-[55vh] flex-col-reverse overflow-y-auto rounded-xl bg-[#efeae2] p-3">
        <MessageList messages={messages} perspective="clinic" />
      </div>
      <ReplyBox slug={slug} contactId={contactId} needsStaff={contact.needs_staff} blocked={blocked} />
    </div>
  );
}
