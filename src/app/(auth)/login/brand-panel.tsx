"use client";

import { motion } from "motion/react";
import { BellRing, CalendarDays, Check, Workflow } from "lucide-react";
import { Brand } from "./brand";
import { Item, rise, stagger } from "@/components/motion";

const drift = (duration: number, delay: number) => ({
  animate: { y: [0, -6, 0] },
  transition: { duration, delay, repeat: Infinity, ease: "easeInOut" as const },
});

function Card({ className, float, children }: { className: string; float: ReturnType<typeof drift>; children: React.ReactNode }) {
  return (
    <motion.div variants={rise} className={className}>
      <motion.div {...float} className="rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgb(11_31_51/0.05),0_12px_32px_-16px_rgb(11_31_51/0.18)]">
        {children}
      </motion.div>
    </motion.div>
  );
}

function CardTitle({ icon: Icon, title, note }: { icon: typeof BellRing; title: string; note: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-7 items-center justify-center rounded-md bg-accent text-primary">
        <Icon className="size-4" />
      </span>
      <span className="text-sm font-medium">{title}</span>
      <span className="ml-auto text-xs text-muted-foreground">{note}</span>
    </div>
  );
}

export function BrandPanel() {
  return (
    <section className="relative hidden overflow-hidden border-r bg-muted lg:flex lg:flex-col lg:gap-10 lg:p-10 xl:p-14">
      {/* Background: a faint grid and two slow teal glows. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_60%_70%,black,transparent_70%)] bg-[size:40px_40px]" />
      <motion.div aria-hidden className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-teal-300/25 blur-3xl" animate={{ x: [0, -40, 0], y: [0, -30, 0] }} transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }} />
      <motion.div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-80 rounded-full bg-sky-200/30 blur-3xl" animate={{ x: [0, 30, 0], y: [0, 40, 0] }} transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }} />

      <Brand className="relative" />

      <motion.div variants={stagger} initial="hidden" animate="show" className="relative my-auto w-full max-w-lg">
        <Item>
          <h2 className="text-4xl leading-[1.12] font-semibold tracking-[-0.03em] text-balance xl:text-[2.75rem]">A smarter way to run your clinic.</h2>
        </Item>
        <Item className="mt-4">
          <p className="max-w-md text-base leading-relaxed text-muted-foreground">
            Simplify patient management, automate daily workflows, and give your team more time to focus on patient care.
          </p>
        </Item>

        {/* Illustration only, with made-up examples, so it is hidden from screen readers. */}
        <div aria-hidden className="relative mt-10 space-y-3 select-none">
          <svg viewBox="0 0 520 120" className="absolute top-1/2 -left-14 w-[190%] max-w-none -translate-y-1/2 text-primary/25">
            <path d="M0 60h120l16-34 24 74 18-52 12 12h90l16-34 24 74 18-52 12 12h170" fill="none" stroke="currentColor" strokeWidth="1.5" />
            {/* Two bright pulses travel along the line, so one is always in view. */}
            <path
              data-testid="heart-pulse"
              d="M0 60h120l16-34 24 74 18-52 12 12h90l16-34 24 74 18-52 12 12h170"
              pathLength="1"
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="0.14 0.36"
              className="animate-[heartline_2.8s_linear_infinite] stroke-teal-500 motion-reduce:hidden"
            />
          </svg>

          <Card className="relative w-[86%]" float={drift(7, 0)}>
            <CardTitle icon={CalendarDays} title="Upcoming appointments" note="Today" />
            <ul className="mt-3 space-y-2 text-sm">
              {[
                ["09:30", "Check-up", "Confirmed", "bg-teal-50 text-teal-800"],
                ["10:15", "Follow-up", "Awaiting reply", "bg-amber-50 text-amber-800"],
              ].map(([time, visit, status, tone]) => (
                <li key={time} className="flex items-center gap-3">
                  <span className="font-medium tabular-nums">{time}</span>
                  <span className="text-muted-foreground">{visit}</span>
                  <span className={`ml-auto rounded-md px-2 py-0.5 text-xs font-medium ${tone}`}>{status}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="relative ml-auto w-[78%]" float={drift(8, 1.2)}>
            <CardTitle icon={BellRing} title="Reminder sent" note="WhatsApp" />
            <p className="mt-2 text-sm text-muted-foreground">“See you tomorrow at 09:30. Can you make it?”</p>
          </Card>

          <Card className="relative ml-6 w-[82%]" float={drift(9, 0.6)}>
            <CardTitle icon={Workflow} title="Waitlist workflow" note="Automatic" />
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {["Cancelled", "Offered", "Filled"].map((step) => (
                <span key={step} className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-primary" />
                  {step}
                </span>
              ))}
            </p>
          </Card>
        </div>
      </motion.div>
    </section>
  );
}
