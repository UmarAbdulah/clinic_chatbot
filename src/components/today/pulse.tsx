"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { BookingDialog } from "@/components/schedule/booking-dialog";
import type { Appointment, Availability, FreeTime } from "@/lib/dashboard/today";
import { dayRange, freeStretches, labelRows, type Span } from "@/lib/dashboard/today-view";
import { clock, SOURCE, STATUS } from "./shared";

const HEIGHT = 100;
const BASE = 60;
const HOUR = 108; // narrowest an hour may be before the timeline scrolls

function beat(x0: number, x1: number, h: number) {
  const p = (f: number) => (x0 + (x1 - x0) * f).toFixed(1);
  const y = BASE;
  return `L${p(0)} ${y}L${p(0.16)} ${y}Q${p(0.23)} ${y - h * 0.22} ${p(0.3)} ${y}L${p(0.36)} ${y + h * 0.14}L${p(0.46)} ${y - h}L${p(0.57)} ${y + h * 0.36}L${p(0.64)} ${y}Q${p(0.76)} ${y - h * 0.38} ${p(0.87)} ${y}L${p(1)} ${y}`;
}

type Doctor = { id: string; name: string; slotMinutes: number };

export type PulseProps = {
  slug: string; date: string; isToday: boolean; isPast: boolean; now: number;
  doctors: Doctor[]; availability: Availability[]; hours: (Span & { doctorId: string })[];
  appointments: Appointment[]; free: FreeTime[];
  doctor: string; matches: (a: Appointment) => boolean; onOpen: (id: string) => void;
};

/** What reception can tell a caller, under each doctor's name. */
function headline(d: Availability, isToday: boolean, now: number, mine: Appointment[]) {
  const current = isToday && mine.find((a) => a.status !== "cancelled" && a.from <= now && now < a.to);
  if (current) return { text: `With ${current.patient.split(" ")[0]} until ${clock(current.to)}`, dot: "bg-sky-400" };
  const TEXT = {
    available: ["Available now", "bg-teal-300"], later: [`Starts ${d.startsAt}`, "bg-sky-400"], full: ["Fully booked", "bg-amber-400"],
    finished: ["Finished for today", "bg-slate-500"], "time-off": ["On time off", "bg-rose-400"], off: ["Not in today", "bg-slate-500"],
  } as const;
  const [text, dot] = TEXT[d.status];
  return { text, dot };
}

export function Pulse({ slug, date, isToday, isPast, now, doctors, availability, hours, appointments, free, doctor, matches, onOpen }: PulseProps) {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setWidth] = useState(0);
  const { start, end } = dayRange(hours, appointments);
  const width = Math.max(measured, ((end - start) / 60) * HOUR);
  const x = (m: number) => Math.round((6 + ((m - start) / (end - start)) * (width - 12)) * 10) / 10;
  const showNow = isToday && now >= start && now <= end;

  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Open on the present, with the last hour still in view.
  const centred = useRef("");
  useEffect(() => {
    if (!measured || centred.current === date) return;
    centred.current = date;
    box.current!.scrollLeft = isToday ? ((now - 180 - start) / (end - start)) * width : 0;
  }, [measured, date, isToday, now, start, end, width]);

  const ticks = [];
  for (let m = start; m <= end; m += 60) if (!showNow || Math.abs(m - now) > 25) ticks.push(m);

  return (
    <div className="md:grid md:grid-cols-[12rem_minmax(0,1fr)]">
      <ul className="md:pt-6">
        {availability.map((d) => {
          const status = headline(d, isToday, now, appointments.filter((a) => a.doctorId === d.id));
          return (
            <li key={d.id} className={`flex flex-col justify-center gap-0.5 border-t border-white/10 py-3 pr-3 transition-opacity md:h-[100px] md:py-0 ${doctor && doctor !== d.id ? "opacity-30" : ""}`}>
              <p className="text-sm font-semibold text-white">
                {d.name} <span className="text-xs font-normal text-slate-400">{d.specialty}</span>
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-300">
                <span aria-hidden className={`size-1.5 rounded-full ${status.dot} animate-[breathe_2s_ease-in-out_infinite] motion-reduce:animate-none`} />
                {status.text}
              </p>
              <p className="text-xs text-slate-400">
                {d.hours && `${d.hours} · `}
                {d.next ? (
                  <BookingDialog
                    slug={slug}
                    doctors={doctors}
                    initial={{ doctorId: d.id, date: d.next.date, at: d.next.at }}
                    trigger={
                      <button type="button" className="cursor-pointer font-semibold text-teal-300 underline decoration-dashed underline-offset-4 outline-none hover:decoration-solid focus-visible:ring-2 focus-visible:ring-teal-300">
                        Next free {d.next.label.replace(" today", "")}
                      </button>
                    }
                  />
                ) : "No free times to offer"}
              </p>
            </li>
          );
        })}
      </ul>

      <div ref={box} data-testid="timeline" className="hidden overflow-x-auto overflow-y-hidden md:block">
        {/* Keyed on the day and filters, so a change sweeps the lines in again. */}
        <motion.div
          key={`${date}-${doctor}`}
          initial={{ clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
          className="relative overflow-x-clip"
          style={{ width }}
        >
          <div className="relative h-6 text-xs text-slate-400 tabular-nums">
            {ticks.map((m) => (
              <span key={m} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full" style={{ left: x(m) }}>{clock(m).replace(":00", "")}</span>
            ))}
          </div>
          {availability.map((d) => {
            const info = doctors.find((o) => o.id === d.id)!;
            const mine = appointments.filter((a) => a.doctorId === d.id).sort((a, b) => a.from - b.from);
            // A cancelled time that has since been rebooked would only clutter the line.
            const shown = mine.filter((a) => a.status !== "cancelled" || !mine.some((b) => b.status !== "cancelled" && b.from < a.to && a.from < b.to));
            const open = free.filter((s) => s.doctorId === d.id);
            const rows = labelRows(shown.map((a) => x((a.from + a.to) / 2)), 74);
            const path = `M${x(start)} ${BASE}` + shown.filter((a) => a.status !== "cancelled").map((a) => beat(x(a.from), x(a.to), a.status === "completed" ? 18 : 28)).join("") + `L${x(end)} ${BASE}`;
            return (
              <div key={d.id} className={`relative border-t border-white/10 transition-opacity ${doctor && doctor !== d.id ? "opacity-30" : ""}`} style={{ height: HEIGHT }}>
                <svg aria-hidden width={width} height={HEIGHT} className="pointer-events-none absolute inset-0 overflow-visible" fill="none">
                  <path d={`M${x(start)} ${BASE}H${x(end)}`} stroke="#345069" strokeWidth="1.5" />
                  {hours.filter((h) => h.doctorId === d.id).map((h) => (
                    <path key={h.from} d={`M${x(Math.max(h.from, showNow ? now : isPast ? h.to : h.from))} ${BASE}H${x(Math.max(h.to, showNow ? now : h.to))}`} stroke="#2f7f82" strokeWidth="2" />
                  ))}
                  {shown.map((a) => {
                    const line = beat(x(a.from), x(a.to), a.status === "completed" ? 18 : a.status === "cancelled" ? 22 : 28).replace(/^L/, "M");
                    const faded = !matches(a);
                    return (
                      <g key={a.id} opacity={faded ? 0.14 : 1}>
                        {a.status === "confirmed" && <path d={line} stroke={STATUS[a.status].line} strokeWidth="7" opacity="0.16" strokeLinejoin="round" />}
                        <path
                          d={line}
                          stroke={STATUS[a.status].line}
                          strokeWidth="2"
                          strokeLinejoin="round"
                          strokeDasharray={a.status === "booked" ? "4 3" : a.status === "cancelled" ? "2 4" : undefined}
                          className={a.offered ? "animate-[march_0.9s_linear_infinite] motion-reduce:animate-none" : undefined}
                        />
                      </g>
                    );
                  })}
                  {/* The running pulse. */}
                  <path
                    data-testid="heart-pulse"
                    d={path}
                    pathLength="1000"
                    stroke="#d5fff6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="55 945"
                    className="animate-[runline_6s_linear_infinite] drop-shadow-[0_0_6px_#2dd4bf] motion-reduce:hidden"
                  />
                </svg>

                {open.map((s) => (
                  <BookingDialog
                    key={s.at}
                    slug={slug}
                    doctors={doctors}
                    initial={{ doctorId: d.id, date, at: s.at }}
                    trigger={
                      <button
                        type="button"
                        aria-label={`Book ${d.name} at ${s.time}`}
                        className="group absolute top-0 h-full cursor-pointer outline-none hover:bg-teal-300/10 focus-visible:bg-teal-300/20"
                        style={{ left: x(s.from), width: x(s.from + info.slotMinutes) - x(s.from) }}
                      >
                        <span className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 translate-y-1 rounded-md bg-teal-300 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-slate-900 opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                          + {clock(s.from)}
                        </span>
                      </button>
                    }
                  />
                ))}
                {freeStretches(open.map((s) => s.from), info.slotMinutes).filter((g) => g.to - g.from >= 60).map((g) => (
                  <span key={g.from} aria-hidden className="pointer-events-none absolute bottom-1 -translate-x-1/2 text-[0.65rem] whitespace-nowrap text-slate-500" style={{ left: x((g.from + g.to) / 2) }}>
                    {Math.floor((g.to - g.from) / 60)}h{(g.to - g.from) % 60 ? ` ${(g.to - g.from) % 60}m` : ""} free
                  </span>
                ))}
                {shown.map((a, i) => {
                  const Icon = SOURCE[a.source].icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onOpen(a.id)}
                      title={`${clock(a.from)} ${a.patient}`}
                      aria-label={`${a.patient}, ${a.time}, ${d.name}, ${STATUS[a.status].label}`}
                      className={`group absolute top-0 z-[2] h-full cursor-pointer rounded-lg outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-teal-300 ${matches(a) ? "" : "opacity-20"}`}
                      style={{ left: x(a.from), width: x(a.to) - x(a.from) }}
                    >
                      {rows[i] !== null && (
                        <span className={`absolute left-1/2 -translate-x-1/2 text-xs font-medium whitespace-nowrap transition-[margin] group-hover:-mt-1 ${STATUS[a.status].name}`} style={{ top: rows[i] ? 17 : 3 }}>
                          {a.patient.split(" ")[0]}
                        </span>
                      )}
                      {a.offered > 0 ? (
                        <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-teal-300/50 bg-teal-950 px-2 py-0.5 text-[0.65rem] font-semibold whitespace-nowrap text-teal-300">
                          Offered to {a.offered} waiting
                        </span>
                      ) : (
                        rows[i] !== null && (
                          <span className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 text-[0.65rem] whitespace-nowrap text-slate-400">
                            <Icon aria-hidden className="size-3" />
                            {clock(a.from)}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
                {showNow && (
                  <span aria-hidden className="pointer-events-none absolute z-[3] size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" style={{ left: x(now), top: BASE }}>
                    <span className="absolute inset-0 animate-ping rounded-full border border-teal-300 motion-reduce:hidden" />
                  </span>
                )}
              </div>
            );
          })}
          {showNow && (
            <>
              <div aria-hidden className="pointer-events-none absolute top-6 bottom-0 left-0 bg-slate-950/25" style={{ width: x(now) }} />
              <div aria-hidden className="pointer-events-none absolute top-4 bottom-0 z-[3] border-l-[1.5px] border-white/80" style={{ left: x(now) }}>
                <b className="absolute -top-4 left-0 -translate-x-1/2 animate-[glow_2s_ease-in-out_infinite] rounded-full bg-white px-2 text-[0.7rem] font-bold whitespace-nowrap text-slate-900 motion-reduce:animate-none">
                  Now {clock(now)}
                </b>
              </div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
