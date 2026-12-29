"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Search } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { RingAvatar } from "./avatar";

export type Chat = { id: string; name: string; phone: string; line: string; ago: string; waiting: boolean; fraction: number; urgent: boolean; window: string };

export function ChatList({ slug, chats, selected, onlyWaiting }: { slug: string; chats: Chat[]; selected?: string; onlyWaiting: boolean }) {
  const [waiting, setWaiting] = useState(onlyWaiting);
  const [term, setTerm] = useState("");
  const t = term.trim().toLowerCase();
  const count = chats.filter((c) => c.waiting).length;
  // Whoever is waiting for a person comes first.
  const shown = chats.filter((c) => (!waiting || c.waiting) && (!t || c.name.toLowerCase().includes(t) || c.phone.includes(t.replace(/^0+|\s/g, ""))))
    .sort((a, b) => Number(b.waiting) - Number(a.waiting));

  return (
    <CalmMotion>
      <div className="flex h-full min-h-0 flex-col bg-[#0b1f33] text-white">
        <div className="space-y-3 p-4">
          <h2 className="text-xl font-semibold tracking-[-0.02em]">Chats</h2>
          <label className="relative block">
            <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-teal-300" />
            <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search chats" placeholder="Name or number"
              className="h-10 w-full rounded-xl border border-white/10 bg-white/10 pr-3 pl-9 text-sm outline-none placeholder:text-slate-400 focus-visible:border-teal-300 focus-visible:ring-3 focus-visible:ring-teal-300/25" />
          </label>
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {([[false, "All", chats.length], [true, "Needs reply", count]] as const).map(([value, label, n]) => (
              <button key={label} type="button" aria-pressed={waiting === value} onClick={() => setWaiting(value)}
                className="relative flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-teal-300">
                {waiting === value && <motion.span layoutId="chat-tab" className="absolute inset-0 rounded-lg bg-white" />}
                <span className={`relative ${waiting === value ? "text-slate-900" : "text-slate-300"}`}>{label} <span className="tabular-nums opacity-60">{n}</span></span>
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-400">{t ? "No chat matches that." : waiting ? "Nobody is waiting for a reply." : "No messages yet."}</p>}
        <ul aria-label="Chats" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          <AnimatePresence initial mode="popLayout">
            {shown.map((c, i) => (
              <motion.li key={c.id} layout="position" initial={{ opacity: 0, x: -18 }} animate={{ opacity: 1, x: 0, transition: { delay: Math.min(i * 0.04, 0.4) } }} exit={{ opacity: 0 }}>
                <Link prefetch={false} href={`/c/${slug}/conversations/${c.id}`} aria-current={selected === c.id ? "page" : undefined} title={c.window}
                  className={`flex items-center gap-3 rounded-2xl p-2.5 outline-none transition hover:translate-x-1 focus-visible:ring-2 focus-visible:ring-teal-300 ${selected === c.id ? "bg-white/15" : c.waiting ? "bg-purple-400/15 hover:bg-purple-400/25" : "hover:bg-white/10"}`}>
                  <RingAvatar name={c.name} fraction={c.fraction} urgent={c.urgent} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{c.name}</span>
                      <span className="shrink-0 text-xs text-slate-400 tabular-nums">{c.ago}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-xs ${c.waiting ? "text-purple-200" : "text-slate-400"}`}>{c.line}</span>
                      {c.waiting && (
                        <span className="relative ml-auto flex size-2.5 shrink-0">
                          <span className="absolute inset-0 animate-ping rounded-full bg-purple-300 motion-reduce:hidden" />
                          <span className="relative size-2.5 rounded-full bg-purple-400" />
                          <span className="sr-only">Needs reply</span>
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </div>
    </CalmMotion>
  );
}
