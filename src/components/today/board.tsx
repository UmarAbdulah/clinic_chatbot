"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { AnimatePresence, animate, motion } from "motion/react";
import { ArrowUpRight, BellRing, CalendarCheck, CalendarX, Check, ChevronLeft, ChevronRight, ListPlus, LoaderCircle, MessageCircle, Plus, Sparkles } from "lucide-react";
import { CalmMotion, Item, Stagger } from "@/components/motion";
import { AppointmentActions } from "@/components/schedule/appointment-actions";
import { BookingDialog } from "@/components/schedule/booking-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Activity, ActivityKind, Appointment, FailedReminder, Status, Waiting } from "@/lib/dashboard/today";
import { buildTimeline, freeStretches } from "@/lib/dashboard/today-view";
import { Attention } from "./attention";
import { Pulse, type PulseProps } from "./pulse";
import { clock, SOURCE, STATUS, StatusChip } from "./shared";

const REMINDER: Record<string, string> = { pending: "Scheduled", sent: "Sent", skipped: "Not sent", failed: "Failed to send" };
const KIND: Record<ActivityKind, typeof BellRing> = {
  booked: CalendarCheck, confirmed: Check, reminder: BellRing, waitlist: ListPlus, cancelled: CalendarX, offer: Sparkles,
};
// Activity: red for a cancellation, purple for a message still waiting on the patient's answer.
const TONE: Partial<Record<Activity["kind"], string>> = {
  cancelled: "bg-red-100 text-red-700",
  reminder: "bg-purple-100 text-purple-700",
  offer: "bg-purple-100 text-purple-700",
};
const PANEL = "min-w-0 rounded-2xl border bg-card p-4";

type Props = Omit<PulseProps, "doctor" | "matches" | "onOpen"> & {
  today: string; prev: string; next: string; dayLabel: string; hello: string; dateLine: string; clinicName: string;
  figures: { label: string; value: number; note: string }[];
  waiting: Waiting[]; activity: Activity[];
  failed: FailedReminder[]; unmarked: Appointment[]; unconfirmed: Appointment[];
  nextUp: Appointment | null; tomorrow: { date: string; booked: number; unconfirmed: number };
};

/** Counts up from zero when it first appears, and from the old value after that. */
function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = animate(0, value, { duration: 1, ease: "easeOut", onUpdate: (v) => setShown(Math.round(v)) });
    return () => run.stop();
  }, [value]);
  return <>{shown}</>;
}

function Arrow({ children }: { children: ReactNode }) {
  return useLinkStatus().pending ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : children;
}

export function TodayBoard(p: Props) {
  const [doctor, setDoctor] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [openId, setOpenId] = useState<string | null>(null);
  const { slug, date, today, isToday, now, appointments, doctors } = p;

  const matches = (a: Appointment) => (!doctor || a.doctorId === doctor) && (!status || a.status === status);
  const shown = appointments.filter(matches);
  // A status filter is a question about bookings, so free time steps aside.
  const open = status ? [] : p.free.filter((s) => !doctor || s.doctorId === doctor);
  const selected = appointments.find((a) => a.id === openId);
  const dayHref = (day: string) => (day === today ? `/c/${slug}` : `/c/${slug}?date=${day}`);
  const actions = (a: Appointment) =>
    a.status !== "cancelled" && (
      <AppointmentActions slug={slug} date={date} doctors={doctors} appointment={{ id: a.id, status: a.status, doctorId: a.doctorId, patient: a.patient }} />
    );

  // The list: appointments in order, with each doctor's free stretches between them.
  const gaps = doctors.flatMap((d) =>
    freeStretches(open.filter((s) => s.doctorId === d.id).map((s) => s.from), d.slotMinutes).map((g) => ({
      ...g,
      doctor: d,
      slot: open.find((s) => s.doctorId === d.id && s.from === g.from)!,
    })),
  );
  const rows = [
    ...buildTimeline(shown, []).flatMap((i) => (i.kind === "appointment" ? [{ from: i.appointment.from, a: i.appointment, gap: null }] : [])),
    ...gaps.map((gap) => ({ from: gap.from, a: null, gap })),
  ].sort((x, y) => x.from - y.from || (x.a ? 0 : 1) - (y.a ? 0 : 1));
  const nowAt = isToday ? rows.findIndex((r) => r.from >= now) : -1;

  const filters = (dark: boolean) => {
    const group = `flex max-w-full overflow-x-auto rounded-lg border p-0.5 ${dark ? "border-white/10 bg-white/5" : "bg-muted"}`;
    const item = (on: boolean) =>
      `min-h-7 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-teal-400 max-md:min-h-9 ${
        on ? (dark ? "bg-white text-slate-900" : "bg-card text-foreground shadow-sm") : dark ? "text-slate-300 hover:text-white" : "text-muted-foreground hover:text-foreground"
      }`;
    const arrow = `flex size-7 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-teal-400 max-md:size-9 ${dark ? "text-slate-300 hover:text-white" : "text-muted-foreground hover:text-foreground"}`;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className={`${group} items-center`}>
          <Link href={dayHref(p.prev)} aria-label="Previous day" className={arrow}><Arrow><ChevronLeft aria-hidden className="size-4" /></Arrow></Link>
          <span className={`min-w-20 text-center text-xs font-semibold ${dark ? "text-white" : ""}`}>{p.dayLabel}</span>
          <Link href={dayHref(p.next)} aria-label="Next day" className={arrow}><Arrow><ChevronRight aria-hidden className="size-4" /></Arrow></Link>
        </div>
        {!isToday && <Link href={dayHref(today)} className={`text-xs font-semibold underline-offset-4 hover:underline ${dark ? "text-teal-300" : "text-primary"}`}>Back to today</Link>}
        <div role="group" aria-label="Filter by doctor" className={group}>
          {[{ id: "", name: "All doctors" }, ...doctors].map((d) => (
            <button key={d.id} type="button" aria-pressed={doctor === d.id} onClick={() => setDoctor(d.id)} className={item(doctor === d.id)}>
              {d.id ? d.name.split(" ").at(-1) : d.name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Filter by status" className={group}>
          {(["", ...Object.keys(STATUS)] as (Status | "")[]).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={item(status === s)}>
              {s ? STATUS[s].label : "All"}
            </button>
          ))}
        </div>
        <Link href={`/c/${slug}/calendar?date=${date}`} className={`ml-auto flex items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline ${dark ? "text-teal-300" : "text-primary"}`}>
          Full calendar <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </div>
    );
  };

  return (
    <CalmMotion>
      <Stagger className="-m-4 md:-m-8">
        <Item className="flex flex-wrap items-center gap-x-8 gap-y-4 bg-[#0b1f33] px-4 pt-5 pb-4 text-white md:px-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em]">{p.hello}</h1>
            <p className="text-sm text-slate-400">{p.clinicName} · {p.dateLine}</p>
          </div>
          <section aria-label="Overview" className="order-3 w-full lg:order-none lg:ml-auto lg:w-auto">
            <dl className="grid grid-cols-3 gap-x-7 gap-y-3 sm:flex">
              {p.figures.map((f) => (
                <div key={f.label} title={f.note} className="flex flex-col-reverse justify-end">
                  <dt className="text-xs text-slate-400">{f.label}</dt>
                  <dd className={`text-3xl font-semibold tracking-[-0.03em] tabular-nums ${f.label === "Cancelled" ? "text-red-400" : f.label === "Available slots" ? "text-teal-300" : ""}`}><Count value={f.value} /></dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            {p.waiting.length > 0 && (
              <a href="#attention" className="flex h-10 items-center gap-2 rounded-lg border border-purple-300/50 px-3 text-sm font-semibold whitespace-nowrap text-purple-300 outline-none hover:bg-purple-300/10 focus-visible:ring-2 focus-visible:ring-purple-300">
                <MessageCircle aria-hidden className="size-4" /> {p.waiting.length} to reply
              </a>
            )}
            {doctors.length > 0 && (
              <BookingDialog
                slug={slug}
                doctors={doctors}
                initial={{ doctorId: doctors[0].id, date: date < today ? today : date, at: "" }}
                trigger={
                  <button type="button" className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-teal-300 px-4 text-sm font-semibold whitespace-nowrap text-slate-900 outline-none transition hover:-translate-y-px hover:shadow-[0_8px_24px_rgb(94_234_212/0.35)] focus-visible:ring-2 focus-visible:ring-white active:scale-95">
                    <Plus aria-hidden className="size-4" /> New booking
                  </button>
                }
              />
            )}
          </div>
          <p data-testid="day-ahead" className="order-last -mt-2 flex w-full flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
            <span>{p.nextUp ? <>Next: <b className="font-semibold text-white">{p.nextUp.patient}</b> at {clock(p.nextUp.from)} with {p.nextUp.doctor}</> : "No more patients today"}</span>
            <Link href={dayHref(p.tomorrow.date)} className="underline-offset-4 hover:underline">
              Tomorrow: {p.tomorrow.booked} booked{p.tomorrow.unconfirmed > 0 && <span className="text-purple-300">, {p.tomorrow.unconfirmed} not confirmed</span>}
            </Link>
          </p>
        </Item>

        {/* Source order is the phone order. Wide screens lift the live lines to the top, under the header. */}
        <div className="flex flex-col gap-4 p-4 md:grid md:grid-cols-2 md:items-start md:px-8 md:pt-0 md:pb-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
          <Item className={`${PANEL} order-1 md:order-3 xl:order-3 ${p.waiting.length + p.failed.length + p.unmarked.length + p.unconfirmed.length ? "border-purple-200 bg-purple-50/60" : ""}`}>
            <Attention slug={slug} waiting={p.waiting} failed={p.failed} unmarked={p.unmarked} unconfirmed={p.unconfirmed} />
          </Item>

          <Item className={`${PANEL} order-2 md:row-span-2 md:row-start-2 xl:row-span-1`}>
            <section aria-label="Schedule">
              <h2 className="mb-2 font-semibold">
                Schedule <span className="text-xs font-normal text-muted-foreground">{shown.length} {shown.length === 1 ? "appointment" : "appointments"}</span>
              </h2>
              <div className="mb-2 md:hidden">{filters(false)}</div>
              {rows.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">{appointments.length ? "Nothing matches these filters." : "No appointments or free times on this day."}</p>
              )}
              <ol className="max-h-[34rem] overflow-y-auto pr-1 max-md:max-h-none">
                <AnimatePresence initial mode="popLayout">
                  {rows.map((r, i) => (
                    <motion.li
                      key={r.a ? r.a.id : `gap-${r.gap.doctor.id}-${r.from}`}
                      layout="position"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, delay: Math.min(i * 0.035, 0.5) } }}
                      exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    >
                      {i === nowAt && (
                        <p className="flex items-center gap-2 py-1 text-xs font-bold tabular-nums after:h-px after:flex-1 after:bg-foreground">{clock(now)}</p>
                      )}
                      {r.a ? (
                        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg px-1.5 py-2 transition hover:translate-x-0.5 hover:bg-muted">
                          <span className="w-16 text-sm font-semibold whitespace-nowrap tabular-nums">{clock(r.a.from)}</span>
                          <span className="min-w-0 flex-1 basis-32">
                            <button type="button" aria-label={`Details for ${r.a.patient}`} onClick={() => setOpenId(r.a.id)} className={`block cursor-pointer text-left text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50 ${r.a.status === "cancelled" ? "text-red-700 line-through" : ""}`}>
                              {r.a.patient}
                            </button>
                            <span className="block text-xs text-muted-foreground">{r.a.doctor} · {SOURCE[r.a.source].label}</span>
                          </span>
                          <StatusChip status={r.a.status} />
                          <span className="relative z-10 empty:hidden max-md:ml-[4.75rem]">{actions(r.a)}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 px-1.5 py-1 text-xs text-muted-foreground">
                          <span className="w-16 whitespace-nowrap tabular-nums">{clock(r.from)}</span>
                          <span className="whitespace-nowrap">{r.gap.doctor.name.split(" ").at(-1)} free until {clock(r.gap.to)}</span>
                          <span aria-hidden className="h-px min-w-2 flex-1 bg-teal-200" />
                          <BookingDialog
                            slug={slug}
                            doctors={doctors}
                            initial={{ doctorId: r.gap.doctor.id, date, at: r.gap.slot.at }}
                            trigger={
                              <button type="button" aria-label={`Book ${r.gap.slot.time} with ${r.gap.doctor.name}`} className="cursor-pointer rounded-md border border-teal-200 px-2.5 py-0.5 font-semibold text-primary outline-none transition hover:bg-primary hover:text-primary-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 max-md:min-h-9">
                                Book
                              </button>
                            }
                          />
                        </div>
                      )}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ol>
            </section>
          </Item>

          <Item className="order-3 min-w-0 rounded-2xl bg-[#0b1f33] px-4 py-3 md:order-1 md:col-span-full md:-mx-8 md:rounded-none md:px-8 md:pt-0">
            <section aria-label="Doctor availability">
              <div className="mb-3 hidden md:block">{filters(true)}</div>
              {doctors.length === 0 ? <p className="py-6 text-sm text-slate-300">No doctors are set up yet.</p> : <Pulse {...p} doctor={doctor} matches={matches} onOpen={setOpenId} />}
            </section>
          </Item>

          <Item className={`${PANEL} order-4`}>
            <section aria-label="Automation activity">
              <h2 className="font-semibold">Automation activity</h2>
              {p.activity.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nothing yet today. Bookings, reminders and waitlist offers will show here.</p>
              ) : (
                <ul className="mt-1">
                  {p.activity.map((a, i) => {
                    const Icon = KIND[a.kind];
                    return (
                      <motion.li key={a.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 + i * 0.07 }} className="relative flex gap-3 py-2">
                        <span aria-hidden className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full ${TONE[a.kind] ?? "bg-accent text-primary"}`}><Icon className="size-3.5" /></span>
                        {i < p.activity.length - 1 && <span aria-hidden className="absolute top-8 bottom-[-0.5rem] left-3 w-px bg-border" />}
                        <span className={`min-w-0 flex-1 text-sm ${a.kind === "cancelled" ? "font-medium text-red-700" : ""}`}>
                          {a.text}
                          {a.test && <span className="ml-1.5 rounded border px-1 text-[0.65rem] font-medium text-muted-foreground uppercase">Test</span>}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{a.time}</span>
                      </motion.li>
                    );
                  })}
                </ul>
              )}
            </section>
          </Item>
        </div>
      </Stagger>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setOpenId(null)}>
        {selected && (
          <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg">{selected.patient}</DialogTitle>
              <DialogDescription>{p.dayLabel} at {selected.time}</DialogDescription>
            </DialogHeader>
            <dl className="divide-y text-sm">
              {[
                ["Status", <StatusChip key="s" status={selected.status} />],
                ["Doctor", `${selected.doctor}${selected.specialty ? ` · ${selected.specialty}` : ""}`],
                ["Booked through", SOURCE[selected.source].label],
                ["Phone", selected.phone || "Removed"],
                ["Reminder", selected.reminder ? REMINDER[selected.reminder] : "None scheduled"],
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" className="h-9">
                <Link prefetch={false} href={`/c/${slug}/patients/${selected.patientId}`}>View patient record</Link>
              </Button>
              {actions(selected)}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </CalmMotion>
  );
}
