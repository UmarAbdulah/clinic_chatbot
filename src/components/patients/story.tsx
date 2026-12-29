"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalmMotion } from "@/components/motion";
import { STATUS } from "@/components/today/shared";
import type { Status } from "@/lib/dashboard/today";
import { gapLabel } from "@/lib/dashboard/patient-view";
import { DOT } from "./shared";

export type Visit = { id: string; at: string; day: string; time: string; doctor: string; status: Status; upcoming: boolean };

const FILTERS: [string, string, (v: Visit) => boolean][] = [
  ["all", "All", () => true],
  ["coming", "Coming", (v) => v.upcoming && v.status !== "cancelled"],
  ["attended", "Attended", (v) => v.status === "completed"],
  ["missed", "Missed", (v) => v.status === "no_show"],
  ["cancelled", "Cancelled", (v) => v.status === "cancelled"],
];

/** Every visit on one line, newest first, with today and the long silences marked. */
export function Story({ visits }: { visits: Visit[] }) {
  const [filter, setFilter] = useState("all");
  const shown = visits.filter(FILTERS.find((f) => f[0] === filter)![2]);
  const todayAt = shown.findIndex((v) => !v.upcoming);

  return (
    <CalmMotion>
      <div className="mb-3 flex flex-wrap gap-1">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
            className={`min-h-8 cursor-pointer rounded-full border px-3 text-xs font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 ${filter === value ? "border-[#0b1f33] bg-[#0b1f33] text-white" : "bg-card text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{visits.length ? "Nothing of that kind." : "No visits yet. Their story starts with the first booking."}</p>
      ) : (
        <ol aria-label="Visits" className="relative">
          <motion.span aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.9, ease: "easeOut" }} className="absolute top-2 bottom-2 left-[0.6rem] w-0.5 origin-top bg-gradient-to-b from-teal-400 to-slate-200" />
          <AnimatePresence initial mode="popLayout">
            {shown.map((v, i) => {
              const gap = i > 0 ? gapLabel((Date.parse(shown[i - 1].at) - Date.parse(v.at)) / 86_400_000) : null;
              return (
                <motion.li key={v.id} layout="position" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0, transition: { delay: Math.min(0.15 + i * 0.08, 0.8) } }} exit={{ opacity: 0 }} className="relative pl-9">
                  {i === todayAt && filter === "all" && <p className="relative py-2 text-xs font-bold tracking-wide uppercase after:absolute after:top-1/2 after:right-0 after:left-12 after:h-px after:bg-foreground">Today</p>}
                  {gap && <p className="border-l-0 py-3 text-xs text-muted-foreground italic">{gap}</p>}
                  <div className="relative py-1.5">
                    <span aria-hidden className={`absolute top-1/2 -left-[2.1rem] size-4 -translate-y-1/2 rounded-full ring-4 ring-background ${v.upcoming && v.status !== "cancelled" ? "border-[3px] border-teal-500 bg-card" : DOT[v.status]}`} />
                    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 transition hover:translate-x-1 hover:shadow-sm ${v.upcoming && v.status !== "cancelled" ? "border-teal-300 bg-teal-50" : "bg-card"}`}>
                      <span>
                        <span className={`block text-sm font-semibold ${v.status === "cancelled" ? "text-red-700 line-through" : ""}`}>{v.day} · {v.time}</span>
                        <span className="block text-xs text-muted-foreground">{v.doctor}</span>
                      </span>
                      <span data-testid="status" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[v.status].chip}`}>{STATUS[v.status].label}</span>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      )}
    </CalmMotion>
  );
}
