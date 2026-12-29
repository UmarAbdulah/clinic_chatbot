"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Check, MessageCircle, UserX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { markStatus } from "@/app/(clinic)/c/[slug]/actions";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import type { Appointment, FailedReminder, Waiting } from "@/lib/dashboard/today";
import { clock } from "./shared";

const SHOWN = 4;
const REMINDER: Record<string, string> = { pending: "Reminder not sent yet", sent: "Reminder sent, no answer", skipped: "No reminder sent", failed: "Reminder failed" };

type Props = { slug: string; waiting: Waiting[]; failed: FailedReminder[]; unmarked: Appointment[]; unconfirmed: Appointment[] };

function Group({ title, tone, total, children }: { title: string; tone: string; total: number; children: ReactNode }) {
  if (!total) return null;
  return (
    <div role="group" aria-label={title} className="border-t pt-3 pb-1 first:border-0">
      <h3 className={`flex items-baseline justify-between text-xs font-semibold tracking-wide uppercase ${tone}`}>
        {title} <span className="tabular-nums">{total}</span>
      </h3>
      <ul>{children}</ul>
      {total > SHOWN && <p className="pb-1 text-xs text-muted-foreground">and {total - SHOWN} more</p>}
    </div>
  );
}

function Phone({ number }: { number: string }) {
  if (!number) return <span>No phone number</span>;
  return <a href={`tel:${number}`} className="font-semibold text-primary tabular-nums underline-offset-4 hover:underline">{number}</a>;
}

/** Someone to phone: who they are, why, and their number. */
function Chase({ name, detail, number }: { name: string; detail: string; number: string }) {
  return (
    <li className="py-2 text-sm">
      <span className="block font-semibold">{name}</span>
      <span className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
        <span>{detail}</span>
        <Phone number={number} />
      </span>
    </li>
  );
}

export function Attention({ slug, waiting, failed, unmarked, unconfirmed }: Props) {
  const { busy, run } = useRun();
  const total = waiting.length + failed.length + unmarked.length + unconfirmed.length;
  const mark = (a: Appointment, status: "completed" | "no_show", done: string) => run(() => markStatus(slug, a.id, status), done);

  return (
    <section id="attention" aria-label="Needs attention" className="scroll-mt-20">
      <h2 className="flex items-baseline gap-2 font-semibold">
        Needs attention {total > 0 && <span className="text-purple-700 tabular-nums">{total}</span>}
      </h2>
      {total === 0 && <p className="mt-3 flex items-center gap-2 text-sm text-teal-800"><Check aria-hidden className="size-4" /> All caught up. Nothing to chase.</p>}
      <div className="mt-2">
        <Group title="Waiting for your reply" tone="text-purple-700" total={waiting.length}>
          <AnimatePresence>
            {waiting.slice(0, SHOWN).map((w, i) => (
              <motion.li key={w.contactId} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.3 + i * 0.08 }}>
                <Link prefetch={false} href={`/c/${slug}/conversations/${w.contactId}`} aria-label={`Open conversation with ${w.name}`} className="group block rounded-lg py-2 outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{w.name}</span>
                    <span className="shrink-0 text-xs font-semibold text-purple-700">{w.ago}</span>
                  </span>
                  <span className="my-1.5 line-clamp-2 block rounded-[4px_14px_14px_14px] border border-purple-200 bg-card px-3 py-2 text-sm">{w.preview}</span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-primary group-hover:underline">
                    <MessageCircle aria-hidden className="size-3.5" /> Open conversation
                  </span>
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </Group>
        {waiting.length > SHOWN && <Link href={`/c/${slug}/conversations?filter=needs-reply`} className="text-sm font-semibold text-primary hover:underline">View all {waiting.length}</Link>}

        <Group title="Reminder did not send" tone="text-red-700" total={failed.length}>
          {failed.slice(0, SHOWN).map((f) => <Chase key={f.id} name={f.patient} detail={f.when} number={f.phone} />)}
        </Group>

        <Group title="Not marked yet" tone="text-orange-700" total={unmarked.length}>
          {unmarked.slice(0, SHOWN).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span className="block font-semibold">{a.patient}</span>
                <span className="block text-xs text-muted-foreground">{clock(a.from)} · {a.doctor}</span>
              </span>
              <span className="flex gap-1.5">
                <Button size="sm" variant="outline" className="h-8 cursor-pointer max-md:h-10" disabled={busy} aria-label={`Mark ${a.patient} as arrived`} onClick={() => mark(a, "completed", "Marked as arrived")}>
                  <Check aria-hidden /> Arrived
                </Button>
                <Button size="sm" variant="outline" className="h-8 cursor-pointer max-md:h-10" disabled={busy} aria-label={`Mark ${a.patient} as no-show`} onClick={() => mark(a, "no_show", "Marked as no-show")}>
                  <UserX aria-hidden /> No-show
                </Button>
              </span>
            </li>
          ))}
        </Group>

        <Group title="Not confirmed yet" tone="text-purple-700" total={unconfirmed.length}>
          {unconfirmed.slice(0, SHOWN).map((a) => (
            <Chase key={a.id} name={a.patient} detail={`${clock(a.from)} · ${REMINDER[a.reminder ?? ""] ?? "No reminder scheduled"}`} number={a.phone} />
          ))}
        </Group>
      </div>
    </section>
  );
}
