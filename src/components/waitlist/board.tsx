"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CalendarDays, Flag, Stethoscope, Ticket, Trophy, Zap } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { gradient, initials } from "@/components/patients/shared";
import { RemoveButton } from "@/app/(clinic)/c/[slug]/waitlist/remove-button";
import type { LaneState } from "@/lib/dashboard/waitlist-view";

export type Runner = { key: string; entry: string; name: string; state: LaneState; label: string };
export type Offer = { id: string; status: "open" | "claimed" | "expired"; when: string; doctor: string; runners: Runner[] };
export type Waiter = { id: string; place: string; name: string; phone: string; wants: string; day: string; waited: string };

/** How far along the track each state sits. It shows what happened, not who is faster. */
const AT: Record<LaneState, number> = { unsent: 0, quiet: 30, waiting: 50, late: 76, won: 100 };
const TONE: Record<LaneState, { dot: string; trail: string; text: string }> = {
  unsent: { dot: "ring-slate-300 opacity-60", trail: "bg-slate-300", text: "text-slate-500" },
  quiet: { dot: "ring-slate-300 opacity-60", trail: "bg-slate-300", text: "text-slate-500" },
  waiting: { dot: "ring-purple-500", trail: "bg-purple-400", text: "text-purple-700" },
  late: { dot: "ring-orange-400", trail: "bg-orange-300", text: "text-orange-700" },
  won: { dot: "ring-teal-500", trail: "bg-teal-500", text: "text-teal-800" },
};

const winner = (o: Offer) => o.runners.find((r) => r.state === "won")?.name;
const result = (o: Offer) => (o.status === "open" ? "Waiting for a YES" : o.status === "expired" ? "Closed" : winner(o) ? `Filled by ${winner(o)}` : "Filled");

function Face({ name, className = "" }: { name: string; className?: string }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white ${gradient(name)} ${className}`}>{initials(name)}</span>;
}

function Lane({ r }: { r: Runner }) {
  const still = useReducedMotion();
  const tone = TONE[r.state];
  const move = still ? { duration: 0 } : { type: "spring" as const, stiffness: 60, damping: 14 };

  return (
    <li className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:items-center sm:gap-4">
      <p className="min-w-0 leading-tight">
        <span className="block truncate font-semibold text-[#0b1f33]">{r.name}</span>
        <span className={`text-xs font-semibold ${tone.text}`}>{r.label}</span>
      </p>
      <div aria-hidden className="relative mr-6 h-11">
        <span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-slate-200" />
        <div className="absolute inset-y-0 right-5 left-5">
          <motion.span initial={{ width: 0 }} animate={{ width: `${AT[r.state]}%` }} transition={move} className={`absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full ${tone.trail}`} />
          <motion.span initial={{ left: "0%" }} animate={{ left: `${AT[r.state]}%` }} transition={move} className="absolute top-0.5 -ml-5">
            {r.state === "waiting" && <span className="absolute inset-0 rounded-full bg-purple-400 opacity-50 motion-safe:animate-ping" />}
            <Face name={r.name} className={`relative size-10 text-sm ring-[3px] ${tone.dot}`} />
          </motion.span>
        </div>
      </div>
    </li>
  );
}

function Race({ o }: { o: Offer }) {
  const open = o.status === "open";
  return (
    <motion.article layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-2xl border bg-white shadow-lg">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-slate-50 to-teal-50 px-4 py-3">
        <div>
          <p className="text-lg font-extrabold text-[#0b1f33] tabular-nums">{o.when}</p>
          <p className="text-sm text-slate-600">{o.doctor}</p>
        </div>
        <motion.p key={o.status} role="status" initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${open ? "bg-purple-100 text-purple-800" : o.status === "claimed" ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-700"}`}>
          {open ? <Zap aria-hidden className="size-4" /> : <Trophy aria-hidden className="size-4" />}
          {result(o)}
        </motion.p>
      </header>
      <div className="relative px-4 py-3">
        <Flag aria-hidden className="absolute top-2 right-3 size-4 text-teal-600" />
        <ul className="space-y-2">{o.runners.map((r) => <Lane key={r.key} r={r} />)}</ul>
      </div>
    </motion.article>
  );
}

export function WaitlistBoard({ slug, line, offers }: { slug: string; line: Waiter[]; offers: Offer[] }) {
  // A race that was open while this page was on screen stays up, so the finish can be seen.
  const [seen, setSeen] = useState<string[]>([]);
  const fresh = offers.filter((o) => o.status === "open" && !seen.includes(o.id)).map((o) => o.id);
  if (fresh.length) setSeen([...seen, ...fresh]);

  const stage = offers.filter((o) => o.status === "open" || seen.includes(o.id));
  const done = offers.filter((o) => !stage.includes(o));
  const open = offers.filter((o) => o.status === "open");
  const figures = [
    ["In line", line.length, "from-teal-400 to-cyan-500"],
    ["Waiting for a YES", open.length, "from-violet-400 to-fuchsia-500"],
    ["Recently filled", offers.filter((o) => o.status === "claimed").length, "from-amber-300 to-orange-500"],
  ] as const;

  return (
    <CalmMotion>
      <div className="space-y-8 overflow-x-clip">
        <header className="rounded-3xl bg-[#0b1f33] p-5 text-white sm:p-7">
          <h1 className="text-3xl font-extrabold tracking-tight">Waitlist</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-300">When an appointment is cancelled, the time is offered to these patients automatically. The first to say yes gets it.</p>
          <dl className="mt-5 grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-3">
            {figures.map(([label, value, tint], i) => (
              <motion.div key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className={`flex flex-col-reverse justify-end rounded-2xl bg-gradient-to-br p-3 text-[#0b1f33] ${tint}`}>
                <dt className="text-xs leading-tight font-bold">{label}</dt>
                <dd className="text-3xl font-extrabold tabular-nums">{value}</dd>
              </motion.div>
            ))}
          </dl>
        </header>

        <section aria-labelledby="now" className="space-y-3">
          <h2 id="now" className="text-xl font-extrabold text-[#0b1f33]">Now offering</h2>
          {stage.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed p-6 text-center">
              <Flag aria-hidden className="mx-auto mb-2 size-8 text-teal-600 motion-safe:animate-[float_3s_ease-in-out_infinite]" />
              <p className="font-semibold text-[#0b1f33]">No race right now</p>
              <p className="text-sm text-muted-foreground">A cancellation starts one automatically.</p>
            </div>
          ) : (
            stage.map((o) => <Race key={o.id} o={o} />)
          )}
        </section>

        <section aria-labelledby="line" className="space-y-3">
          <div>
            <h2 id="line" className="text-xl font-extrabold text-[#0b1f33]">The line</h2>
            <p className="text-sm text-muted-foreground">Numbers show who joined first. A freed time only goes to people it matches.</p>
          </div>
          {line.length === 0 ? (
            <p className="rounded-2xl border-2 border-dashed p-6 text-center text-muted-foreground"><Ticket aria-hidden className="mx-auto mb-2 size-8" />Nobody is waiting.</p>
          ) : (
            <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {line.map((w, i) => {
                  const racing = open.find((o) => o.runners.some((r) => r.entry === w.id && r.state === "waiting"));
                  return (
                    <motion.li key={w.id} layout initial={{ opacity: 0, y: -30, rotate: -3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, y: 60, rotate: 8 }}
                      transition={{ type: "spring", stiffness: 260, damping: 22, delay: Math.min(i, 12) * 0.05 }} whileHover={{ y: -4 }}
                      className="flex overflow-hidden rounded-2xl border bg-white shadow-md">
                      <div className={`flex w-14 shrink-0 flex-col items-center justify-center border-r-4 border-dotted border-white bg-gradient-to-b text-white ${gradient(w.name)}`}>
                        <Ticket aria-hidden className="mb-1 size-4" />
                        <span className="text-lg font-extrabold tabular-nums">{w.place}</span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-2 p-3">
                        <div className="flex items-center gap-2">
                          <Face name={w.name} className="size-10 text-sm" />
                          <p className="min-w-0 leading-tight">
                            <span className="block truncate font-bold text-[#0b1f33]">{w.name}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">{w.phone}</span>
                          </p>
                        </div>
                        <p className="flex flex-wrap gap-1.5 text-xs font-semibold">
                          <span className="flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-teal-900"><Stethoscope aria-hidden className="size-3" />{w.wants}</span>
                          <span className="flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-sky-900"><CalendarDays aria-hidden className="size-3" />{w.day}</span>
                        </p>
                        {racing && <p className="rounded-lg bg-purple-100 px-2 py-1 text-xs font-semibold text-purple-800">Offered {racing.when}, waiting for reply</p>}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-600">{w.waited}</span>
                          <RemoveButton slug={slug} id={w.id} name={w.name} />
                        </div>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
          )}
        </section>

        <section aria-labelledby="done" className="space-y-3">
          <h2 id="done" className="text-xl font-extrabold text-[#0b1f33]">Finished races</h2>
          {done.length === 0 ? (
            <p className="text-sm text-muted-foreground">Your recent freed-time offers will appear here.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {done.map((o, i) => (
                <motion.li key={o.id} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.05 }}
                  className={`rounded-2xl border p-4 ${o.status === "claimed" ? "border-teal-200 bg-gradient-to-br from-teal-50 to-white" : "bg-slate-50"}`}>
                  <div className="flex items-center gap-3">
                    {winner(o) ? <Face name={winner(o)!} className="size-12 ring-4 ring-amber-300" /> : <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-dashed text-slate-400"><Flag className="size-5" /></span>}
                    <p className="min-w-0 leading-tight">
                      <span className="block font-bold text-[#0b1f33]">{result(o)}</span>
                      <span className="text-xs text-muted-foreground">{o.when} · {o.doctor}</span>
                    </p>
                  </div>
                  <ul className="mt-3 space-y-1 text-xs">
                    {o.runners.map((r) => (
                      <li key={r.key} className="flex justify-between gap-2">
                        <span className="truncate">{r.name}</span>
                        <span className={`shrink-0 font-semibold ${TONE[r.state].text}`}>{r.label}</span>
                      </li>
                    ))}
                  </ul>
                </motion.li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </CalmMotion>
  );
}
