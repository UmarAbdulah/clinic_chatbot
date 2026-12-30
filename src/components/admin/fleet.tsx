"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { animate, motion } from "motion/react";
import { ArrowUpRight, Rocket, TriangleAlert, Wrench } from "lucide-react";
import { gradient, initials } from "@/components/patients/shared";
import { blip } from "@/lib/dashboard/admin-view";

export type FleetClinic = {
  id: string; name: string; slug: string; live: boolean; active: boolean; tokenInvalid: boolean;
  messages: number; estimatedUsd: number; appointments: number;
};

const trouble = (c: FleetClinic) => c.tokenInvalid || !c.active;

/** Counts up to the value once. */
function Count({ value, money }: { value: number; money?: boolean }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = animate(0, value, { duration: 1.2, ease: "easeOut", onUpdate: setShown });
    return () => run.stop();
  }, [value]);
  return <>{money ? `$${shown.toFixed(2)}` : Math.round(shown)}</>;
}

function Radar({ clinics }: { clinics: FleetClinic[] }) {
  const ring = (live: boolean) => clinics.filter((c) => c.live === live);
  return (
    <section aria-label="Radar" className="relative mx-auto aspect-square w-full max-w-72">
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-full border border-teal-300/40 bg-[#071626]">
        <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_290deg,#2dd4bf66_360deg)] motion-safe:animate-[spin_6s_linear_infinite]" />
        {[84, 74, 42].map((d) => <span key={d} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-teal-300/25" style={{ width: `${d}%`, height: `${d}%` }} />)}
        <span className="absolute top-1/2 left-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-300 shadow-[0_0_14px_#5eead4]" />
      </div>
      {[true, false].flatMap((live) =>
        ring(live).map((c, i) => {
          const p = blip(i, ring(live).length, live);
          return (
            <motion.div key={c.id} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.1, type: "spring" }} className="absolute -mt-4 -ml-4" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <Link href={`/admin/clinics/${c.id}`} title={c.name} aria-label={`${c.name}, ${c.live ? "live" : "demo"}${trouble(c) ? ", needs attention" : ""}`}
                className={`grid size-8 place-items-center rounded-full text-[0.65rem] font-extrabold text-[#0b1f33] outline-none hover:scale-125 focus-visible:ring-3 focus-visible:ring-white ${trouble(c) ? "bg-rose-400 motion-safe:animate-pulse" : c.live ? "bg-teal-300 shadow-[0_0_14px_#5eead4]" : "bg-amber-300 shadow-[0_0_10px_#fcd34d]"}`}>
                {initials(c.name)}
              </Link>
            </motion.div>
          );
        }),
      )}
    </section>
  );
}

export function Fleet({ clinics }: { clinics: FleetClinic[] }) {
  const sorted = [...clinics].sort((a, b) => Number(trouble(b)) - Number(trouble(a)));
  const sum = (k: "messages" | "appointments" | "estimatedUsd") => clinics.reduce((n, c) => n + c[k], 0);
  const figures = [
    ["Live clinics", clinics.filter((c) => c.live).length, false, "from-teal-300 to-cyan-400"],
    ["In demo", clinics.filter((c) => !c.live).length, false, "from-amber-200 to-orange-400"],
    ["Messages this month", sum("messages"), false, "from-violet-300 to-fuchsia-400"],
    ["Appointments this month", sum("appointments"), false, "from-sky-300 to-indigo-400"],
    ["Est. Meta cost", sum("estimatedUsd"), true, "from-rose-300 to-pink-400"],
  ] as const;

  return (
    <div className="space-y-6">
      <header className="grid items-center gap-6 rounded-3xl bg-[#0b1f33] p-5 text-white sm:p-7 md:grid-cols-[minmax(0,1fr)_18rem]">
        <div>
          <p className="text-xs font-bold tracking-[0.25em] text-teal-300 uppercase">Your fleet</p>
          <h1 className="text-4xl font-extrabold tracking-tight">Clinics</h1>
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {figures.map(([label, value, money, tint], i) => (
              <motion.div key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className={`flex flex-col-reverse justify-end rounded-2xl bg-gradient-to-br last:col-span-2 p-3 text-[#0b1f33] ${tint}`}>
                <dt className="text-xs leading-tight font-bold">{label}</dt>
                <dd className="text-2xl font-extrabold tabular-nums sm:text-3xl"><Count value={value} money={money} /></dd>
              </motion.div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-300">Radar: inner ring is live (teal), outer ring is demo (amber), red needs attention.</p>
        </div>
        <Radar clinics={clinics} />
      </header>

      {clinics.length === 0 && (
        <p className="rounded-2xl border-2 border-dashed p-8 text-center text-muted-foreground">No clinics yet. <Link className="font-semibold underline" href="/admin/clinics/new">Create the first one</Link>.</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((c, i) => (
          <motion.article key={c.id} aria-labelledby={`clinic-${c.id}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} whileHover={{ y: -5 }}
            className="overflow-hidden rounded-3xl border bg-white shadow-lg">
            <div className={`relative h-20 bg-gradient-to-br ${gradient(c.name)}`}>
              <span className={`absolute top-3 right-3 flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${c.live ? "bg-white text-teal-800" : "bg-[#0b1f33] text-amber-300"}`}>
                {c.live ? <span aria-hidden className="size-2 rounded-full bg-teal-500 motion-safe:animate-pulse" /> : <Rocket aria-hidden className="size-3" />}
                {c.live ? "Live" : "Demo"}
              </span>
              <span aria-hidden className={`absolute -bottom-7 left-4 grid size-16 place-items-center rounded-2xl bg-gradient-to-br text-xl font-extrabold text-white ring-4 ring-white ${gradient(c.name)}`}>{initials(c.name)}</span>
            </div>
            <div className="space-y-3 p-4 pt-10">
              <h2 id={`clinic-${c.id}`} className="truncate text-lg font-extrabold text-[#0b1f33]">{c.name}</h2>
              {!c.active && <p className="rounded-lg bg-slate-200 px-2 py-1 text-xs font-bold text-slate-700">Inactive</p>}
              {c.tokenInvalid && <p className="flex items-center gap-1 rounded-lg bg-rose-100 px-2 py-1 text-xs font-bold text-rose-800"><TriangleAlert aria-hidden className="size-3.5" />WhatsApp disconnected</p>}
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[["Messages this month", c.messages], ["Appointments", c.appointments], ["Est. cost", `$${c.estimatedUsd.toFixed(2)}`]].map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse rounded-xl bg-slate-50 p-2">
                    <dt className="text-[0.65rem] leading-tight font-semibold text-muted-foreground">{label}</dt>
                    <dd className="text-lg font-extrabold text-[#0b1f33] tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <Link href={`/admin/clinics/${c.id}`} className="flex h-11 items-center justify-center gap-1 rounded-xl border text-sm font-bold text-[#0b1f33] hover:bg-slate-50"><Wrench aria-hidden className="size-4" />Set up</Link>
                <Link href={`/c/${c.slug}`} className="flex h-11 items-center justify-center gap-1 rounded-xl bg-[#0b1f33] text-center text-sm font-bold text-white hover:bg-[#12304d]">Open dashboard<ArrowUpRight aria-hidden className="size-4 shrink-0" /></Link>
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  );
}
