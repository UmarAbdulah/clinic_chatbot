"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, animate, motion } from "motion/react";
import { ChevronLeft, ChevronRight, CheckCheck, Check, Send, TriangleAlert } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { wave } from "@/lib/dashboard/usage-view";

export type UsageMonth = {
  key: string; name: string; short: string;
  replies: number; freeUsed: number; reminders: number; marketing: number; usd: number;
  days: number[]; upto: number; sent: number; delivered: number; read: number; failed: number;
};

/** Counts from zero to the value when it appears or changes. */
function Money({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = animate(0, value, { duration: 1.1, ease: "easeOut", onUpdate: setShown });
    return () => run.stop();
  }, [value]);
  return <>${shown.toFixed(2)}</>;
}

const Rule = () => <div aria-hidden className="my-4 border-t-2 border-dashed border-slate-300" />;

const line = (i: number) => ({ initial: { opacity: 0, y: -10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.25 + i * 0.09 } });

/** The month as a till receipt: what it is likely to cost, and why. */
function Receipt({ m, free }: { m: UsageMonth; free: number }) {
  const stamps = Math.ceil((m.freeUsed / free) * 100);
  const left = Math.max(0, free - m.freeUsed);
  const low = left <= free * 0.2;
  const quiet = m.sent + m.failed + m.replies + m.reminders === 0;

  return (
    <motion.div key={m.key} initial={{ clipPath: "inset(0 0 100% 0)", y: -24 }} animate={{ clipPath: "inset(0 0 0% 0)", y: 0 }} exit={{ rotate: 4, y: 60, opacity: 0 }} transition={{ duration: 0.9, ease: [0.3, 0.7, 0.4, 1] }}
      className="relative bg-white px-6 pt-6 pb-8 font-mono text-sm text-slate-900 shadow-xl [clip-path:inset(0)] [mask:linear-gradient(#000_0_0)_top/100%_calc(100%-10px)_no-repeat,conic-gradient(from_-45deg_at_bottom,#0000,#000_1deg_89deg,#0000_90deg)_bottom/20px_10px_repeat-x]">
      <motion.p {...line(0)} className="text-center text-xs font-bold tracking-[0.25em] uppercase">{m.name}</motion.p>
      <Rule />
      <motion.div {...line(1)} className="relative text-center">
        <p className="text-xs uppercase">{quiet ? "Nothing sent" : "Likely cost so far"}</p>
        <p className="text-5xl font-bold tracking-tight tabular-nums"><Money value={m.usd} /></p>
        <motion.span initial={{ scale: 2.4, opacity: 0, rotate: -24 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} transition={{ delay: 1, type: "spring", stiffness: 300, damping: 16 }}
          className="mt-1 inline-block rounded border-2 border-teal-600 px-2 text-xs font-bold tracking-widest text-teal-700 uppercase">
          Estimate
        </motion.span>
      </motion.div>
      <Rule />
      <motion.div {...line(2)}>
        <p className="flex justify-between font-bold"><span>Free replies</span><span className="tabular-nums">{m.freeUsed.toLocaleString("en-GB")} of {free.toLocaleString("en-GB")}</span></p>
        <div aria-hidden className="my-2 grid gap-[3px]" style={{ gridTemplateColumns: "repeat(20, minmax(0, 1fr))" }}>
          {Array.from({ length: 100 }, (_, i) => (
            <span key={i} className="aspect-square rounded-[2px] border border-slate-300">
              {i < stamps && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.7 + i * 0.012 }} className={`block size-full rounded-[1px] ${low ? "bg-orange-400" : "bg-teal-500"}`} />}
            </span>
          ))}
        </div>
        <p className={`text-xs ${low ? "font-bold text-orange-600" : "text-slate-500"}`}>{left.toLocaleString("en-GB")} left. Each box is {free / 100} replies.</p>
      </motion.div>
      <Rule />
      <motion.dl {...line(3)} className="space-y-1">
        {[
          ["Replies to patients", m.replies],
          ["Reminders and alerts", m.reminders],
          ...(m.marketing ? [["Charged as marketing", m.marketing]] : []),
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dt>{label}</dt>
            <span aria-hidden className="flex-1 border-b border-dotted border-slate-400" />
            <dd className="font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </motion.dl>
      <Rule />
      <motion.p {...line(4)} className="text-center text-xs text-slate-500">Meta bills your WhatsApp account directly.<br />Simulator messages are free and not counted.</motion.p>
    </motion.div>
  );
}

const STEPS = [
  { key: "sent", label: "Sent", icon: Send, tint: "from-sky-400 to-indigo-500" },
  { key: "delivered", label: "Delivered", icon: Check, tint: "from-teal-400 to-cyan-600" },
  { key: "read", label: "Read", icon: CheckCheck, tint: "from-emerald-400 to-green-600" },
  { key: "failed", label: "Failed", icon: TriangleAlert, tint: "from-rose-400 to-red-600" },
] as const;

export function UsageBoard({ months, free }: { months: UsageMonth[]; free: number }) {
  // Newest first.
  const [at, setAt] = useState(0);
  const [day, setDay] = useState<number | null>(null);
  const m = months[at];
  const busiest = m.days.indexOf(Math.max(...m.days));
  const peak = Math.max(10, ...months[at].days);
  const most = Math.max(1, ...months.map((x) => x.sent));
  // The water stops at today: days still to come are unknown, not empty.
  const edge = (1000 * (m.upto - 1)) / Math.max(1, m.days.length - 1);
  const shore = wave(m.days.slice(0, m.upto), edge, 150);
  const pick = (i: number) => { setAt(i); setDay(null); };
  const arrow = "flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-teal-300 disabled:cursor-default disabled:opacity-30";

  return (
    <CalmMotion>
      <div className="-m-4 overflow-x-clip md:-m-8">
        <header className="bg-[#0b1f33] px-4 pt-5 pb-14 text-white md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-semibold tracking-[-0.03em]">Usage</h1>
              <p className="text-sm text-slate-300">What your clinic has sent on WhatsApp, and what it is likely to cost.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Previous month" disabled={at === months.length - 1} onClick={() => pick(at + 1)} className={arrow}><ChevronLeft aria-hidden className="size-4" /></button>
              <span aria-live="polite" className="min-w-36 text-center text-sm font-semibold">{m.name}</span>
              <button type="button" aria-label="Next month" disabled={at === 0} onClick={() => pick(at - 1)} className={arrow}><ChevronRight aria-hidden className="size-4" /></button>
            </div>
          </div>
        </header>

        <div className="grid items-start gap-6 px-4 pb-8 md:px-8 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          {/* The receipt feeds out of a slot at the foot of the header. */}
          <section aria-label="Running tab" className="relative -mt-9 px-1">
            <div aria-hidden className="relative z-10 h-4 rounded-full bg-slate-900 shadow-[inset_0_3px_6px_rgb(0_0_0/0.7)] ring-4 ring-slate-700" />
            <div className="-mt-2 px-3">
              <AnimatePresence mode="wait">
                <Receipt key={m.key} m={m} free={free} />
              </AnimatePresence>
            </div>
          </section>

          <div className="min-w-0 space-y-4 lg:pt-6">
            <section aria-label="Delivery" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {STEPS.map((s, i) => (
                <motion.div key={`${m.key}-${s.key}`} data-testid={s.key} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.1 }}
                  className="rounded-3xl border bg-card p-4 shadow-sm">
                  <span aria-hidden className={`flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md ${s.tint}`}><s.icon className="size-5" /></span>
                  <p className="mt-3 text-3xl font-semibold tabular-nums">{m[s.key]}</p>
                  <p className="text-xs text-muted-foreground">{s.label}{s.key !== "failed" && s.key !== "sent" && m.sent > 0 && ` · ${Math.round((m[s.key] / m.sent) * 100)}%`}</p>
                </motion.div>
              ))}
            </section>

            <section aria-label="Day by day" className="overflow-hidden rounded-3xl bg-[#0b1f33] p-4 text-white">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Day by day</h2>
                <p aria-live="polite" className="text-xs text-teal-300">
                  {day !== null ? `${day + 1} ${m.short}: ${day < m.upto ? `${m.days[day]} sent` : "still to come"}` : m.sent ? `Busiest: ${busiest + 1} ${m.short}, ${m.days[busiest]} sent` : "Calm water. Your first message will make a ripple."}
                </p>
              </div>
              <div className="relative mt-3 h-40">
                <svg key={m.key} aria-hidden viewBox="0 0 1000 150" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
                  <motion.path d={`${shore}L${edge} 150L0 150Z`} fill="url(#sea)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.8 }} />
                  <motion.path d={shore} stroke="#5eead4" strokeWidth="2.5" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: "easeInOut" }} />
                  <defs>
                    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#2dd4bf" stopOpacity="0.45" />
                      <stop offset="1" stopColor="#2dd4bf" stopOpacity="0.03" />
                    </linearGradient>
                  </defs>
                </svg>
                {/* One strip per day to point at or tab to. */}
                <div className="absolute inset-0 flex">
                  {m.days.map((n, i) => (
                    <button key={i} type="button" aria-label={`${i + 1} ${m.short}: ${i < m.upto ? `${n} sent` : "still to come"}`} onMouseEnter={() => setDay(i)} onMouseLeave={() => setDay(null)} onFocus={() => setDay(i)} onBlur={() => setDay(null)}
                      className="group relative min-w-0 flex-1 outline-none hover:bg-white/10 focus-visible:bg-white/15">
                      {n > 0 && <span aria-hidden className="absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-white" style={{ bottom: `${(n / peak) * 100}%` }} />}
                    </button>
                  ))}
                </div>
              </div>
              <div aria-hidden className="mt-1 flex justify-between text-[0.65rem] text-slate-400"><span>1 {m.short}</span><span>{Math.ceil(m.days.length / 2)}</span><span>{m.days.length}</span></div>
            </section>

            <section aria-label="Last six months" className="rounded-3xl border bg-card p-4">
              <h2 className="font-semibold">Last six months</h2>
              <div className="mt-3 flex items-end gap-2">
                {[...months].reverse().map((x, i) => {
                  const index = months.length - 1 - i;
                  return (
                    <button key={x.key} type="button" aria-pressed={index === at} aria-label={`${x.name}: ${x.sent} sent`} onClick={() => pick(index)} className="group flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="text-xs font-semibold tabular-nums">{x.sent}</span>
                      <span className="flex h-24 w-full items-end">
                        <motion.span initial={{ height: 0 }} animate={{ height: `${Math.max(6, (x.sent / most) * 100)}%` }} transition={{ delay: 0.4 + i * 0.07, type: "spring", stiffness: 160, damping: 18 }}
                          className={`w-full rounded-t-xl rounded-b-md transition-colors ${index === at ? "bg-gradient-to-t from-teal-600 to-cyan-400" : "bg-slate-200 group-hover:bg-teal-200"}`} />
                      </span>
                      <span className="text-xs text-muted-foreground">{x.short}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </CalmMotion>
  );
}
