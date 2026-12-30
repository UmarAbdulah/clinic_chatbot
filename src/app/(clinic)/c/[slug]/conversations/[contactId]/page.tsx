import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, UserRound } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { MessageList } from "@/components/chat/message-list";
import { RingAvatar } from "@/components/inbox/avatar";
import { ChatList } from "@/components/inbox/chat-list";
import { loadChats } from "@/components/inbox/load";
import { requireClinicMember } from "@/lib/auth";
import { thread } from "@/lib/dashboard/conversations";
import { replyWindow } from "@/lib/dashboard/inbox-view";
import { asUser } from "@/lib/db";
import { ReplyBox } from "./reply-box";

export default async function ThreadPage({ params }: PageProps<"/c/[slug]/conversations/[contactId]">) {
  const { slug, contactId } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) notFound();
  const [data, chats] = await Promise.all([asUser(user.id, (tx) => thread(tx, clinic.id, contactId)), loadChats(user.id, clinic.id)]);
  if (!data) notFound();
  const { contact, messages } = data;
  const name: string = contact.name ?? "New contact";
  const window = replyWindow(contact.last_inbound_at, new Date());
  const blocked = contact.opted_out ? "opted_out" : window.fraction === 0 ? "outside_window" : null;

  return (
    <div className="-m-4 flex h-[calc(100dvh-3.5rem)] overflow-hidden md:-m-8">
      <AutoRefresh />
      <div className="hidden w-80 shrink-0 md:block xl:w-96">
        <ChatList slug={slug} chats={chats} selected={contactId} onlyWaiting={false} />
      </div>
      <div key={contactId} className="flex min-w-0 flex-1 animate-in flex-col duration-300 fade-in slide-in-from-right-4 motion-reduce:animate-none">
        <header className="border-b bg-card">
          <div className="flex items-center gap-3 px-4 py-3">
            <Link href={`/c/${slug}/conversations`} aria-label="All chats" className="flex size-9 items-center justify-center rounded-full hover:bg-muted md:hidden"><ArrowLeft aria-hidden className="size-4" /></Link>
            <RingAvatar name={name} fraction={window.fraction} urgent={window.urgent} size="size-14" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-semibold tracking-[-0.01em]">{name}</h1>
              <p className="truncate text-xs text-muted-foreground tabular-nums">{contact.phone}</p>
              <p data-testid="reply-window" className={`text-xs font-semibold ${window.fraction === 0 ? "text-muted-foreground" : window.urgent ? "text-orange-600" : "text-teal-700"}`}>
                {window.fraction === 0 ? window.label : `${window.label} to reply free`}
              </p>
            </div>
            {contact.patient_id && (
              <Link prefetch={false} href={`/c/${slug}/patients/${contact.patient_id}`} className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-sm">
                <UserRound aria-hidden className="size-3.5" /> <span className="max-sm:sr-only">Patient record</span>
              </Link>
            )}
          </div>
          {/* The window draining away. */}
          <div aria-hidden className="h-1 bg-muted">
            <div className={`h-full rounded-r-full transition-[width] duration-700 ${window.urgent ? "bg-orange-400" : "bg-gradient-to-r from-teal-400 to-cyan-400"}`} style={{ width: `${window.fraction * 100}%` }} />
          </div>
        </header>
        {/* Column-reverse keeps the newest message in view. */}
        <div data-testid="thread" className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-[#efeae2] bg-[radial-gradient(rgb(11_31_51/0.07)_1px,transparent_1px)] bg-[size:18px_18px] p-4 [&_li]:animate-in [&_li]:fade-in [&_li]:slide-in-from-bottom-2 [&_li]:duration-300 motion-reduce:[&_li]:animate-none">
          <div className="mx-auto w-full max-w-2xl">
            <MessageList messages={messages} perspective="clinic" timeZone={clinic.timezone} />
          </div>
        </div>
        <div className="border-t bg-card p-3">
          <div className="mx-auto max-w-2xl">
            <ReplyBox slug={slug} contactId={contactId} needsStaff={contact.needs_staff} blocked={blocked} />
          </div>
        </div>
      </div>
    </div>
  );
}
