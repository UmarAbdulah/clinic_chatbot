import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { RingAvatar } from "@/components/inbox/avatar";
import { ChatList } from "@/components/inbox/chat-list";
import { loadChats } from "@/components/inbox/load";
import { requireClinicMember } from "@/lib/auth";

export default async function ConversationsPage({ params, searchParams }: PageProps<"/c/[slug]/conversations">) {
  const { slug } = await params;
  const only = (await searchParams).filter === "needs-reply";
  const { user, clinic } = await requireClinicMember(slug);
  const chats = await loadChats(user.id, clinic.id);
  const waiting = chats.filter((c) => c.waiting);

  return (
    <div className="-m-4 flex h-[calc(100dvh-3.5rem)] overflow-hidden md:-m-8">
      <AutoRefresh />
      <div className="w-full shrink-0 md:w-80 xl:w-96">
        <ChatList key={String(only)} slug={slug} chats={chats} onlyWaiting={only} />
      </div>
      <section aria-label="Waiting room" className="relative hidden min-w-0 flex-1 flex-col items-center justify-center overflow-y-auto p-8 md:flex">
        <h1 className="sr-only">Conversations</h1>
        <div aria-hidden className="pointer-events-none absolute top-1/4 left-1/4 size-72 animate-[breathe_6s_ease-in-out_infinite] rounded-full bg-teal-300/20 blur-3xl motion-reduce:animate-none" />
        <div aria-hidden className="pointer-events-none absolute right-1/4 bottom-1/4 size-72 animate-[breathe_8s_ease-in-out_infinite] rounded-full bg-purple-300/20 blur-3xl motion-reduce:animate-none" />
        {waiting.length === 0 ? (
          <div className="relative animate-in text-center duration-700 zoom-in-75">
            <span className="mx-auto flex size-24 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-white shadow-2xl"><CheckCheck aria-hidden className="size-10" /></span>
            <p className="mt-4 text-2xl font-semibold">All caught up</p>
            <p className="text-sm text-muted-foreground">The assistant is handling every chat. Pick one to read it.</p>
          </div>
        ) : (
          <div className="relative text-center">
            <p className="text-2xl font-semibold tracking-[-0.02em]">{waiting.length} {waiting.length === 1 ? "person is" : "people are"} waiting for you</p>
            <p className="text-sm text-muted-foreground">The ring is the time left to reply free on WhatsApp.</p>
            <ul className="mt-8 flex flex-wrap items-start justify-center gap-8">
              {waiting.slice(0, 8).map((c, i) => (
                <li key={c.id} className="animate-in duration-500 fill-mode-both zoom-in-50 fade-in" style={{ animationDelay: `${i * 90}ms` }}>
                  <Link prefetch={false} href={`/c/${slug}/conversations/${c.id}`} className="group flex w-40 flex-col items-center gap-2 rounded-3xl p-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="animate-[float_5s_ease-in-out_infinite] drop-shadow-xl motion-reduce:animate-none" style={{ animationDelay: `${i * -1.3}s` }}>
                      <span className="block transition-transform duration-300 group-hover:scale-110"><RingAvatar name={c.name} fraction={c.fraction} urgent={c.urgent} size="size-24 text-2xl" /></span>
                    </span>
                    <span className="max-w-full truncate font-semibold">{c.name}</span>
                    <span className="line-clamp-2 rounded-2xl rounded-tl-sm border bg-card px-3 py-1.5 text-xs shadow-sm">{c.line}</span>
                    <span className={`text-xs font-semibold ${c.urgent ? "text-orange-600" : "text-teal-700"}`}>{c.window}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
