"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Check, Rocket } from "lucide-react";
import { reached } from "@/lib/dashboard/admin-view";

/** The four steps from demo to live, with a rocket at the furthest one reached. */
export function LaunchPath({ steps }: { steps: [string, boolean][] }) {
  const at = reached(steps.map(([, done]) => done));
  const done = steps.filter(([, d]) => d).length;
  return (
    <section aria-label="Launch path" className="rounded-2xl bg-white/10 p-4">
      <p className="mb-9 text-sm font-bold text-teal-200">{done} of {steps.length} done</p>
      <ol className="grid grid-cols-4 gap-1">
        {steps.map(([label, ok], i) => (
          <li key={label} className="relative flex flex-col items-center gap-2 text-center">
            {i > 0 && (
              <span aria-hidden className="absolute top-5 right-1/2 h-1 w-full bg-white/15">
                <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: i < at ? 1 : 0 }} transition={{ delay: i * 0.25, duration: 0.4 }} className="block h-full origin-left bg-teal-300" />
              </span>
            )}
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.2, type: "spring" }}
              className={`relative z-10 grid size-11 place-items-center rounded-full text-sm font-extrabold ${ok ? "bg-teal-300 text-[#0b1f33] shadow-[0_0_20px_#5eead4aa]" : "border-2 border-white/30 bg-[#12304d] text-white"}`}>
              {ok ? <Check aria-hidden className="size-5" /> : i + 1}
              {i === Math.min(at, steps.length - 1) && (
                <motion.span aria-hidden className="absolute -top-7" animate={{ y: [0, -6, 0] }} transition={{ duration: 1.6, repeat: Infinity }}>
                  <Rocket className="size-6 -rotate-45 fill-amber-300 text-amber-300" />
                </motion.span>
              )}
            </motion.span>
            <span className="text-[0.7rem] leading-tight font-semibold sm:text-sm">{label}<span className="sr-only">: {ok ? "done" : "not yet"}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Stage({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.08 }} className="overflow-hidden rounded-3xl border bg-white shadow-md">
      <h2 className="flex items-center gap-3 border-b p-4 text-lg font-extrabold text-[#0b1f33]">
        <span aria-hidden className={`grid size-9 place-items-center rounded-xl bg-gradient-to-br text-sm ${done ? "from-teal-300 to-emerald-400" : "from-violet-200 to-fuchsia-300"}`}>{done ? <Check className="size-5" /> : n}</span>
        {title}
      </h2>
      <div className="space-y-4 p-4 sm:p-5">{children}</div>
    </motion.section>
  );
}
