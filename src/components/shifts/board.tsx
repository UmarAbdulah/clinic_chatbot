"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Cloud, Moon, Plus, Sun, Trash2 } from "lucide-react";
import { setDoctorHours } from "@/app/(clinic)/c/[slug]/settings/actions";
import { CalmMotion } from "@/components/motion";
import { gradient, initials } from "@/components/patients/shared";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isIn, length, minutes, setDays, short, sky, span, type DayShift, type Phase, type Shift } from "@/lib/dashboard/shifts-view";

export type ShiftDoctor = { id: string; name: string; specialty: string; active: boolean; week: DayShift[] };

const DAYS = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]] as const;
const surname = (name: string) => name.replace(/^Dr\.?\s+/i, "");

/** Edits one day, and can copy it to other days in the same save. */
function DayEditor({ slug, doctor, weekday, onClose }: { slug: string; doctor: ShiftDoctor; weekday: number; onClose: () => void }) {
  const [shifts, setShifts] = useState<Shift[]>(() => doctor.week.filter((r) => r.weekday === weekday).map(({ start, end }) => ({ start, end })));
  const [days, setChosen] = useState<number[]>([weekday]);
  const { busy, run } = useRun();
  const label = DAYS.find(([d]) => d === weekday)![1];
  const change = (i: number, patch: Partial<Shift>) => setShifts(shifts.map((s, n) => (n === i ? { ...s, ...patch } : s)));

  return (
    <form
      className="min-w-0 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setDoctorHours(slug, doctor.id, setDays(doctor.week, days, shifts)), "Shifts saved", onClose);
      }}
    >
      <div className="-mx-4 -mt-4 rounded-t-xl bg-gradient-to-br from-[#0b1f33] via-indigo-900 to-violet-800 p-5 text-white">
        <DialogTitle className="text-2xl font-extrabold">{label}</DialogTitle>
        <DialogDescription className="text-violet-100">{doctor.name} · repeats every week</DialogDescription>
      </div>
      <div className="space-y-2">
        {shifts.length === 0 && <p className="rounded-lg border-2 border-dashed p-3 text-center text-sm text-muted-foreground">Day off</p>}
        {shifts.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label={`Shift ${i + 1} start`} type="time" required value={s.start} onChange={(e) => change(i, { start: e.target.value })} className="h-11 min-w-0 px-1.5 text-sm md:text-sm" />
            <span aria-hidden>–</span>
            <Input aria-label={`Shift ${i + 1} end`} type="time" required value={s.end} onChange={(e) => change(i, { end: e.target.value })} className="h-11 min-w-0 px-1.5 text-sm md:text-sm" />
            <Button type="button" variant="outline" className="size-11 shrink-0" aria-label={`Remove shift ${i + 1}`} onClick={() => setShifts(shifts.filter((_, n) => n !== i))}>
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
        ))}
        {shifts.length < 4 && (
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setShifts([...shifts, { start: "", end: "" }])}>
            <Plus aria-hidden className="size-4" /> Add shift
          </Button>
        )}
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Use these shifts on</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {DAYS.map(([d, name]) => (
            <label key={d} className="flex h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border text-xs font-semibold has-checked:border-teal-600 has-checked:bg-teal-50">
              <input type="checkbox" className="accent-teal-600" checked={days.includes(d)} disabled={d === weekday}
                onChange={(e) => setChosen(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />
              {name.slice(0, 3)}
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" className="h-11 w-full" disabled={busy}>Save shifts</Button>
    </form>
  );
}

const SKY: Record<Phase, string> = {
  morning: "from-[#ff9a8b] to-[#ffd36e]",
  day: "from-[#38bdf8] to-[#99f6e4]",
  evening: "from-[#7c3aed] to-[#fb7185]",
  night: "from-[#0b1f33] to-[#312e81]",
};
const STARS = [[6, 14], [15, 40], [27, 9], [39, 30], [52, 12], [64, 44], [73, 18], [86, 36], [94, 10]];
const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
/** Today's shifts drawn along a 24 hour strip. */
const bar = (r: Shift) => {
  const at = (t: string) => ((Number(t.slice(0, 2)) * 60 + Number(t.slice(3))) / 1440) * 100;
  return { left: `${at(r.start)}%`, width: `${at(r.end) - at(r.start)}%` };
};

function Face({ name, className = "" }: { name: string; className?: string }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white ${gradient(name)} ${className}`}>{initials(surname(name))}</span>;
}

function Sky({ minute, inNow }: { minute: number; inNow: ShiftDoctor[] }) {
  const now = sky(minute);
  return (
    <section aria-label="Right now" className={`relative isolate overflow-hidden rounded-t-3xl bg-gradient-to-br px-4 pt-5 pb-16 sm:px-7 ${SKY[now.phase]}`}>
      <div aria-hidden className="absolute inset-0 -z-10">
        {now.phase === "night"
          ? STARS.map(([x, y], i) => <span key={x} className="absolute size-1 rounded-full bg-white motion-safe:animate-pulse" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.3}s` }} />)
          : [["12%", "58%", 7], ["58%", "8%", 9], ["80%", "62%", 6]].map(([left, top, d]) => (
            <motion.span key={left} className="absolute text-white/60" style={{ left, top }} animate={{ x: [0, 24, 0] }} transition={{ duration: Number(d) * 2, repeat: Infinity, ease: "easeInOut" }}>
              <Cloud className="size-12 fill-current" />
            </motion.span>
          ))}
        <motion.span initial={{ left: "0%", top: "70%" }} animate={{ left: `${8 + now.across * 78}%`, top: `${48 - Math.sin(now.across * Math.PI) * 38}%` }} transition={{ duration: 1.4, ease: "easeOut" }} className="absolute">
          {now.body === "sun"
            ? <Sun className="size-14 fill-amber-200 text-amber-200 drop-shadow-[0_0_24px_#fde68a]" />
            : <Moon className="size-12 fill-slate-100 text-slate-100 drop-shadow-[0_0_20px_#e0e7ff]" />}
        </motion.span>
      </div>

      <div className="inline-block max-w-full rounded-2xl bg-[#0b1f33]/85 p-4 text-white shadow-xl backdrop-blur sm:p-5">
        <h1 className="text-xs font-bold tracking-[0.25em] text-teal-300 uppercase">Shifts</h1>
        <p className="mt-1 text-5xl font-extrabold tracking-tight tabular-nums">{clock(minute)}</p>
        <p className="mt-1 text-lg font-bold">{inNow.length === 0 ? "Nobody is in right now" : `${inNow.length} doctor${inNow.length === 1 ? "" : "s"} in right now`}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {inNow.map((d, i) => (
            <motion.li key={d.id} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 + i * 0.08, type: "spring" }} className="flex items-center gap-2 rounded-full bg-white/10 py-1 pr-3 pl-1 text-sm font-semibold">
              <Face name={d.name} className="size-7 text-xs" />{d.name}
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Window({ rows, label, today, inNow, name, delay, onClick }: { rows: DayShift[]; label: string; today: boolean; inNow: boolean; name: string; delay: number; onClick: () => void }) {
  const lit = rows.length > 0;
  return (
    <motion.button type="button" onClick={onClick} aria-label={`${label}, ${lit ? span(rows) : "day off"}${inNow ? ", in now" : ""}`}
      initial={{ opacity: 0.15 }} animate={{ opacity: 1 }} transition={{ delay, duration: 0.35 }} whileHover={{ y: -4, scale: 1.04 }} whileTap={{ scale: 0.95 }}
      className={`relative flex h-32 w-full min-w-0 cursor-pointer flex-col items-center overflow-hidden rounded-t-full rounded-b-lg border-2 px-0.5 pt-5 pb-2 text-center outline-none focus-visible:ring-4 focus-visible:ring-white sm:h-40 sm:border-4 ${
        inNow ? "border-teal-200 bg-gradient-to-b from-[#5eead4] to-[#a7f3d0] text-[#0b1f33] shadow-[0_0_28px_#5eead4aa]"
          : lit ? "border-amber-100 bg-gradient-to-b from-[#fff3b0] via-[#ffc857] to-[#ff8a5b] text-[#0b1f33] shadow-[0_0_20px_#ffc85766]"
            : "border-[#27496b] bg-[repeating-linear-gradient(180deg,#16314d_0_9px,#1f4060_9px_11px)] text-[#b6c8da]"}`}>
      <span className={`text-[0.65rem] font-extrabold tracking-wide uppercase sm:text-xs ${today ? "rounded-full bg-[#0b1f33] px-1.5 text-white" : ""}`}>{label.slice(0, 3)}</span>
      <span className="flex flex-1 flex-col items-center justify-center gap-1 leading-none font-extrabold tabular-nums">
        {lit ? (
          rows.slice(0, 2).map((r) => <span key={r.start} className="text-[0.7rem] sm:text-sm">{short(r.start)}<span className="block text-[0.6rem] opacity-60 sm:inline sm:text-sm">–</span>{short(r.end)}</span>)
        ) : (
          <><Moon aria-hidden className="size-4" /><span className="text-xs">Off</span></>
        )}
        {rows.length > 2 && <span className="text-[0.65rem]">+{rows.length - 2} more</span>}
      </span>
      {inNow ? (
        <motion.span aria-hidden animate={{ y: [0, -3, 0] }} transition={{ duration: 2, repeat: Infinity }}><Face name={name} className="size-6 text-[0.6rem] ring-2 ring-white sm:size-8 sm:text-xs" /></motion.span>
      ) : (
        <span aria-hidden className="relative h-1.5 w-4/5 overflow-hidden rounded-full bg-black/15">
          {rows.map((r) => <span key={r.start} className="absolute inset-y-0 bg-[#0b1f33]/70" style={bar(r)} />)}
        </span>
      )}
    </motion.button>
  );
}

export function ShiftsBoard({ slug, today, minute, doctors }: { slug: string; today: number; minute: number; doctors: ShiftDoctor[] }) {
  const [editing, setEditing] = useState<{ id: string; weekday: number } | null>(null);
  const doctor = doctors.find((d) => d.id === editing?.id);
  const inNow = doctors.filter((d) => d.active && isIn(d.week, today, minute));

  return (
    <CalmMotion>
      <div className="overflow-x-clip">
        <Sky minute={minute} inNow={inNow} />

        <div className="relative -mt-8 rounded-t-[2rem] rounded-b-3xl bg-[#0b1f33] p-2 shadow-2xl sm:p-5">
          <p className="mx-auto mb-4 w-fit rounded-full border-2 border-teal-400 px-4 py-1 text-center text-xs font-bold tracking-widest text-teal-200 uppercase shadow-[0_0_18px_#2dd4bf88]">Tap a window to set hours</p>

          {doctors.length === 0 && (
            <p className="p-6 text-center text-slate-300">
              No doctors yet. <Link href={`/c/${slug}/settings`} className="font-semibold text-white underline">Add one in Settings</Link>.
            </p>
          )}

          <div className="space-y-3">
            {doctors.map((d, n) => (
              <motion.section key={d.id} aria-labelledby={`doc-${d.id}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.1 }}
                className={`rounded-2xl border-b-8 border-[#27496b] bg-gradient-to-b from-[#12304d] to-[#0f2842] p-2 sm:p-4 xl:grid xl:grid-cols-[14rem_1fr] xl:items-center xl:gap-5 ${d.active ? "" : "saturate-[0.25]"}`}>
                <div className="mb-3 flex items-center gap-3 text-white xl:mb-0">
                  <Face name={d.name} className="size-12 ring-2 ring-white/70" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <h2 id={`doc-${d.id}`} className="truncate text-base font-extrabold">{d.name}</h2>
                    <p className="truncate text-xs text-slate-300">{d.specialty}</p>
                    {!d.active && <p className="text-xs font-bold text-orange-300">Not taking bookings</p>}
                    <p className="mt-0.5 text-sm font-bold text-amber-200 tabular-nums">{length(minutes(d.week))} a week</p>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 sm:gap-2">
                  {DAYS.map(([weekday, label], i) => (
                    <Window key={weekday} rows={d.week.filter((r) => r.weekday === weekday)} label={label} name={d.name}
                      today={weekday === today} inNow={d.active && weekday === today && isIn(d.week, today, minute)}
                      delay={0.2 + n * 0.15 + i * 0.04} onClick={() => setEditing({ id: d.id, weekday })} />
                  ))}
                </div>
              </motion.section>
            ))}
          </div>

          <p className="p-3 text-center text-sm text-slate-300">
            Holidays and one-off days off are added under each doctor in <Link href={`/c/${slug}/settings`} className="font-semibold text-white underline">Settings</Link>.
            Changing a shift does not move appointments already booked.
          </p>
        </div>
      </div>

      <Dialog open={!!doctor} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto [&>button]:text-white">
          {doctor && editing && <DayEditor key={`${doctor.id}-${editing.weekday}`} slug={slug} doctor={doctor} weekday={editing.weekday} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </CalmMotion>
  );
}
