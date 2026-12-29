"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, LoaderCircle, Plus, Zap } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { BookingDialog } from "@/components/schedule/booking-dialog";
import { AppointmentDetails } from "@/components/today/details";
import { clock, STATUS } from "@/components/today/shared";
import { firstFree, type layoutDay, type Part } from "@/lib/dashboard/calendar-view";
import type { Appointment, FreeTime } from "@/lib/dashboard/today";

type Doctor = { id: string; name: string; slotMinutes: number };
export type CalendarDay = ReturnType<typeof layoutDay<Doctor, Appointment, FreeTime>> & { short: string; long: string; isToday: boolean };

type Props = {
  slug: string; date: string; today: string; view: "day" | "week"; title: string; filter: string;
  prev: string; next: string; start: number; end: number; now: number; horizon: number;
  allDoctors: Doctor[]; days: CalendarDay[];
};

const HOUR = 64; // pixels
const surname = (name: string) => name.split(" ").at(-1)!;
const hours = (minutes: number) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)}h`, minutes % 60 && `${minutes % 60}m`].filter(Boolean).join(" ") || "0h";
/** Block colours on the light canvas, on top of the shared status pill colours. */
const EDGE = { booked: "border-purple-500", confirmed: "border-teal-500", completed: "border-green-500", no_show: "border-orange-500", cancelled: "border-red-500" };

function Arrow({ children }: { children: React.ReactNode }) {
  return useLinkStatus().pending ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : children;
}

/** How full a day is, as a ring that draws itself. */
function Ring({ percent }: { percent: number }) {
  return (
    <svg aria-hidden viewBox="0 0 36 36" className="size-9 shrink-0 -rotate-90 md:size-7 xl:size-9">
      <circle cx="18" cy="18" r="15" fill="none" strokeWidth="4" className="stroke-slate-200" />
      {percent > 0 && (
        <motion.circle cx="18" cy="18" r="15" fill="none" strokeWidth="4" strokeLinecap="round" className={percent >= 80 ? "stroke-amber-500" : "stroke-teal-500"}
          initial={{ pathLength: 0 }} animate={{ pathLength: percent / 100 }} transition={{ duration: 0.8, ease: "easeOut" }} />
      )}
    </svg>
  );
}

export function CalendarBoard(p: Props) {
  const [part, setPart] = useState<Part>("any");
  const [openId, setOpenId] = useState<string | null>(null);
  const { slug, view, days, start, end, filter } = p;
  const height = ((end - start) / 60) * HOUR;
  const top = (m: number) => ((m - start) / (end - start)) * 100;
  const span = (from: number, to: number) => ({ top: `${top(from)}%`, height: `${top(to) - top(from)}%` });
  const href = (over: { date?: string; view?: string; doctor?: string }) => {
    const doctor = over.doctor ?? filter;
    return { pathname: `/c/${slug}/calendar`, query: { date: over.date ?? p.date, view: over.view ?? view, ...(doctor ? { doctor } : {}) } };
  };
  const next = firstFree(days, part, 3);
  const openDay = days.find((d) => d.tracks.some((t) => [...t.booked, ...t.cancelled].some((a) => a.id === openId)));
  const selected = openDay?.tracks.flatMap((t) => [...t.booked, ...t.cancelled]).find((a) => a.id === openId);
  const ticks = [];
  for (let m = start; m < end; m += 60) ticks.push(m);
  const inPart = (from: number) => part === "any" || (part === "morning" ? from < 720 : from >= 720);

  const pill = (on: boolean) => `rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-teal-300 max-md:py-2 ${on ? "bg-white text-slate-900" : "text-slate-300 hover:text-white"}`;
  const group = "flex max-w-full overflow-x-auto rounded-lg border border-white/10 bg-white/5 p-0.5";
  const arrow = "flex size-7 items-center justify-center rounded-md text-slate-300 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-teal-300 max-md:size-9";

  const book = (day: CalendarDay, doctor: Doctor, slot: FreeTime, className: string, label: React.ReactNode, style?: React.CSSProperties) => (
    <BookingDialog
      key={slot.at}
      slug={slug}
      doctors={p.allDoctors}
      initial={{ doctorId: doctor.id, date: day.day, at: slot.at }}
      trigger={<button type="button" aria-label={`Book ${doctor.name} on ${day.short} at ${slot.time}`} className={className} style={style}>{label}</button>}
    />
  );

  /** One doctor's column on one day. */
  const track = (day: CalendarDay, t: CalendarDay["tracks"][number]) => {
    const wide = view === "day";
    return (
      <div key={t.doctor.id} data-testid="track" className="relative min-w-0 flex-1 overflow-hidden rounded-lg" style={{ height }}>
        {/* Outside working hours, and time already gone, stays hatched. */}
        <div aria-hidden className="absolute inset-0 rounded-lg bg-[repeating-linear-gradient(135deg,#eef2f6_0_5px,#f8fafc_5px_10px)]" />
        {t.hours.map((h) => <div key={h.from} aria-hidden className="absolute inset-x-0 bg-slate-100" style={span(h.from, h.to)} />)}

        {t.windows.map((w, i) => (
          <motion.div key={w.from} initial={{ opacity: 0, scaleY: 0.4 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ delay: 0.15 + i * 0.05 }}
            className="absolute inset-x-0 origin-top rounded-md border border-teal-300 bg-gradient-to-b from-teal-50 to-white shadow-[inset_0_0_12px_rgb(45_212_191/0.18)]" style={span(w.from, w.to)}>
            {w.to - w.from >= 45 && (
              <span className="pointer-events-none absolute inset-x-0 top-1.5 text-center text-[0.65rem] leading-tight font-semibold text-teal-700">
                {hours(w.to - w.from)}{wide && ` open · ${clock(w.from)}`}
              </span>
            )}
            {w.slots.map((s) => book(day, t.doctor, s,
              `group absolute inset-x-0 cursor-pointer rounded-sm outline-none transition-opacity hover:bg-teal-500/20 focus-visible:bg-teal-500/30 ${inPart(s.from) ? "" : "bg-white/80"}`,
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[0.65rem] font-bold text-teal-900 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">+ {clock(s.from)}</span>,
              { top: `${((s.from - w.from) / (w.to - w.from)) * 100}%`, height: `${(t.doctor.slotMinutes / (w.to - w.from)) * 100}%` },
            ))}
          </motion.div>
        ))}

        {t.booked.map((a, i) => (
          <motion.button key={a.id} type="button" onClick={() => setOpenId(a.id)}
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }} whileHover={{ scale: 1.04 }}
            title={`${clock(a.from)} ${a.patient}`} aria-label={`${a.patient}, ${a.time}, ${a.doctor}, ${STATUS[a.status].label}`}
            className={`absolute inset-x-0 z-[2] min-h-4 cursor-pointer overflow-hidden rounded-md border-l-4 px-1 text-left text-[0.65rem] leading-4 font-semibold whitespace-nowrap shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${STATUS[a.status].chip} ${EDGE[a.status]}`}
            style={span(a.from, a.to)}>
            {wide ? `${clock(a.from)} · ${a.patient} · ${STATUS[a.status].label}` : a.patient.split(" ")[0]}
          </motion.button>
        ))}

        {/* A cancelled time is free again, so it sits to one side and the rest stays bookable. */}
        {t.cancelled.map((a) => (
          <button key={a.id} type="button" onClick={() => setOpenId(a.id)} title={`Cancelled: ${a.patient}, ${clock(a.from)}`}
            aria-label={`${a.patient}, ${a.time}, ${a.doctor}, Cancelled`}
            className={`absolute right-0 z-[3] min-h-4 cursor-pointer overflow-hidden rounded-md border border-red-500 bg-red-100 px-0.5 text-[0.65rem] leading-[0.9rem] font-bold whitespace-nowrap text-red-800 outline-none focus-visible:ring-2 focus-visible:ring-red-700 ${wide ? "w-1/2" : "w-1/2 text-center"}`}
            style={span(a.from, a.to)}>
            ✕{wide && <> <span className="line-through">{clock(a.from)} · {a.patient}</span> · Cancelled</>}
          </button>
        ))}

        {day.isToday && p.now >= start && p.now <= end && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[4] border-t-2 border-slate-900" style={{ top: `${top(p.now)}%` }} />}
      </div>
    );
  };

  /** The same records as a list, for narrow screens. */
  const list = (day: CalendarDay) => day.tracks.map((t) => {
    const rows = [
      ...[...t.booked, ...t.cancelled].map((a) => ({ from: a.from, a, w: null })),
      ...t.windows.map((w) => ({ from: w.from, a: null, w })),
    ].sort((x, y) => x.from - y.from);
    return (
      <section key={t.doctor.id} className="rounded-2xl border bg-card p-3">
        <h2 className="mb-1 text-sm font-semibold">{t.doctor.name}</h2>
        <ul aria-label={t.doctor.name} className="space-y-1.5">
          {rows.length === 0 && <li className="text-sm text-muted-foreground">Nothing on this day.</li>}
          {rows.map((r) => r.a ? (
            <li key={r.a.id}>
              <button type="button" onClick={() => setOpenId(r.a.id)} className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border-l-4 px-3 py-2.5 text-left text-sm font-semibold ${STATUS[r.a.status].chip} ${EDGE[r.a.status]}`}>
                <span className={r.a.status === "cancelled" ? "line-through" : ""}>{clock(r.from)} · {r.a.patient}</span>
                <span className="text-xs">{STATUS[r.a.status].label}</span>
              </button>
            </li>
          ) : (
            <li key={`w${r.from}`}>
              {book(day, t.doctor, r.w.slots[0], "flex w-full cursor-pointer items-center justify-between rounded-lg border border-teal-300 bg-teal-50 px-3 py-2.5 text-sm text-teal-800",
                <><span>{hours(r.w.to - r.w.from)} open · {clock(r.w.from)} to {clock(r.w.to)}</span><Plus aria-hidden className="size-4" /></>)}
            </li>
          ))}
        </ul>
      </section>
    );
  });

  const ruler = (
    <div aria-hidden className="relative w-10 shrink-0 text-right text-[0.65rem] text-muted-foreground tabular-nums" style={{ height }}>
      {ticks.map((m) => <span key={m} className="absolute right-1 whitespace-nowrap" style={{ top: `${top(m)}%` }}>{clock(m).replace(":00", "")}</span>)}
    </div>
  );

  return (
    <CalmMotion>
      <div className="-m-4 overflow-x-clip md:-m-8">
        <header className="space-y-3 bg-[#0b1f33] px-4 py-5 text-white md:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="mr-auto">
              <h1 className="text-2xl font-semibold tracking-[-0.025em]">Calendar</h1>
              <p className="text-sm text-slate-400">{p.title}</p>
            </div>
            <div className={`${group} items-center`}>
              <Link href={href({ date: p.prev })} aria-label="Earlier" className={arrow}><Arrow><ChevronLeft aria-hidden className="size-4" /></Arrow></Link>
              <Link href={href({ date: p.today })} className={pill(false)}>Today</Link>
              <Link href={href({ date: p.next })} aria-label="Later" className={arrow}><Arrow><ChevronRight aria-hidden className="size-4" /></Arrow></Link>
            </div>
            <div className={group}>
              {(["day", "week"] as const).map((v) => <Link key={v} href={href({ view: v })} aria-current={view === v || undefined} className={pill(view === v)}>{v === "day" ? "Day" : "Week"}</Link>)}
            </div>
            <div className={group}>
              <Link href={href({ doctor: "" })} className={pill(!filter)}>All doctors</Link>
              {p.allDoctors.map((d) => <Link key={d.id} href={href({ doctor: d.id })} className={pill(filter === d.id)}>{d.name}</Link>)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-teal-300"><Zap aria-hidden className="size-3.5" /> Next free</span>
            <div className={group}>
              {([["any", "Any time"], ["morning", "Morning"], ["afternoon", "Afternoon"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={part === value} onClick={() => setPart(value)} className={`cursor-pointer ${pill(part === value)}`}>{label}</button>
              ))}
            </div>
            <div role="group" aria-label="Next free times" className="flex flex-wrap gap-2">
              {next.length === 0 && <span className="text-sm text-slate-400">Nothing free in this view. Try a later date.</span>}
              {next.map((f) => {
                const day = days.find((d) => d.day === f.day)!;
                const doctor = p.allDoctors.find((d) => d.id === f.doctorId)!;
                return (
                  <BookingDialog
                    key={`${f.doctorId}${f.slot.at}`}
                    slug={slug}
                    doctors={p.allDoctors}
                    initial={{ doctorId: doctor.id, date: f.day, at: f.slot.at }}
                    trigger={
                      <motion.button type="button" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }}
                        aria-label={`Next free: ${day.short} ${clock(f.slot.from)} with ${doctor.name}`}
                        className="cursor-pointer rounded-lg border border-dashed border-teal-300/60 bg-teal-300/10 px-3 py-1.5 text-left text-xs text-teal-100 outline-none hover:bg-teal-300/20 focus-visible:ring-2 focus-visible:ring-teal-300">
                        <b className="font-semibold text-white">{day.short} · {clock(f.slot.from)}</b> {surname(doctor.name)}
                      </motion.button>
                    }
                  />
                );
              })}
            </div>
          </div>
        </header>

        <motion.div key={`${view}-${p.date}-${filter}`} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} className="p-4 md:px-8 md:pb-8">
          {p.allDoctors.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No doctors are set up yet.</p>
          ) : view === "week" ? (
            <>
              <div className="flex flex-col gap-3 md:flex-row md:gap-2">
                <div className="hidden md:block md:pt-[5.75rem]">{ruler}</div>
                {days.map((d) => (
                  <section key={d.day} data-testid="day" aria-label={d.long} className={`min-w-0 flex-1 rounded-2xl border bg-card p-2 ${d.isToday ? "border-teal-400 shadow-[0_0_0_3px_rgb(45_212_191/0.2)]" : ""}`}>
                    <Link href={href({ view: "day", date: d.day })} className="mb-2 flex items-center gap-2 overflow-hidden rounded-lg p-1 whitespace-nowrap outline-none md:h-14 md:gap-1.5 xl:gap-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                      <Ring percent={d.filled} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{d.short}</span>
                        <span className="block text-[0.65rem] leading-tight text-muted-foreground">{d.filled}% booked<br />{hours(d.freeMinutes)} free</span>
                      </span>
                    </Link>
                    <div className="mb-1 hidden gap-1 text-center text-[0.6rem] font-medium text-muted-foreground md:flex">
                      {d.tracks.map((t) => <span key={t.doctor.id} className="min-w-0 flex-1 truncate">{surname(t.doctor.name)}</span>)}
                    </div>
                    <div className="hidden gap-1 md:flex">{d.tracks.map((t) => track(d, t))}</div>
                    {/* Phone: one bar per doctor; tap the day above to open it. */}
                    <div aria-hidden className="space-y-1 md:hidden">
                      {d.tracks.map((t) => (
                        <div key={t.doctor.id} className="flex items-center gap-2 text-[0.65rem] text-muted-foreground">
                          <span className="w-14 truncate">{surname(t.doctor.name)}</span>
                          <span className="relative h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                            {t.windows.map((w) => <span key={w.from} className="absolute inset-y-0 bg-teal-200" style={{ left: `${top(w.from)}%`, width: `${top(w.to) - top(w.from)}%` }} />)}
                            {t.booked.map((a) => <span key={a.id} className={`absolute inset-y-0 min-w-1 border-l-4 ${EDGE[a.status]}`} style={{ left: `${top(a.from)}%`, width: `${top(a.to) - top(a.from)}%` }} />)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </>
          ) : (
            days.map((d) => (
              <div key={d.day}>
                <div className="hidden gap-3 md:flex">
                  <div className="pt-8">{ruler}</div>
                  {d.tracks.map((t) => (
                    <section key={t.doctor.id} className="min-w-0 flex-1 rounded-2xl border bg-card p-2">
                      <h2 className="mb-2 truncate text-sm font-semibold">{t.doctor.name}</h2>
                      <div className="flex">{track(d, t)}</div>
                    </section>
                  ))}
                </div>
                <div className="space-y-3 md:hidden">{list(d)}</div>
              </div>
            ))
          )}
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {(["booked", "confirmed", "completed", "no_show", "cancelled"] as const).map((s) => (
              <span key={s} className={`rounded border-l-4 px-1.5 font-medium ${STATUS[s].chip} ${EDGE[s]}`}>{STATUS[s].label}</span>
            ))}
            <span className="rounded border border-teal-300 bg-teal-50 px-1.5 font-medium text-teal-800">Open: press to book</span>
            <span>Bookable up to {p.horizon} days ahead.</span>
          </p>
        </motion.div>
      </div>
      <AppointmentDetails slug={slug} date={openDay?.day ?? p.date} when={openDay?.long ?? ""} doctors={p.allDoctors} appointment={selected} onClose={() => setOpenId(null)} />
    </CalmMotion>
  );
}
