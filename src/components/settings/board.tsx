"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Tabs } from "radix-ui";
import { motion } from "motion/react";
import { BellRing, Building2, CalendarDays, Check, Hourglass, Info, MessagesSquare, Plus, Stethoscope, Users, X } from "lucide-react";
import { updateBotSettings, updateClinicProfile } from "@/app/(clinic)/c/[slug]/settings/actions";
import { DoctorForm, InviteForm, RemoveButton, TimeOffForm } from "@/app/(clinic)/c/[slug]/settings/forms";
import { CalmMotion } from "@/components/motion";
import { gradient, initials } from "@/components/patients/shared";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { infoText } from "@/lib/bot/info-text";
import { templateText } from "@/lib/templates";

export type Profile = { name: string; address: string; phone: string };
export type Rules = {
  reminderHours: number[]; cutoffMinutes: number; maxRecipients: number; horizonDays: number; retentionDays: number;
  openingHours: string; parking: string; fees: string; website: string;
};
export type SettingsDoctor = {
  id: string; name: string; specialty: string; slotMinutes: number; active: boolean;
  timeOff: { id: string; from: string; to: string; reason: string }[];
};
export type Member = { id: string; email: string; you: boolean };

const SECTIONS = [
  ["clinic", "Clinic", Building2, "from-teal-300 to-cyan-400"],
  ["rules", "Booking rules", BellRing, "from-violet-300 to-fuchsia-400"],
  ["info", "Patient info", Info, "from-amber-200 to-orange-400"],
  ["doctors", "Doctors", Stethoscope, "from-rose-300 to-pink-400"],
  ["team", "Team logins", Users, "from-sky-300 to-indigo-400"],
] as const;
type Section = (typeof SECTIONS)[number][0];

const RULE_KEYS = ["reminderHours", "cutoffMinutes", "maxRecipients", "horizonDays", "retentionDays"] as const;
const INFO_KEYS = ["openingHours", "parking", "fees", "website"] as const;
const pick = <T extends object, K extends keyof T>(from: T, keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, from[k]])) as Pick<T, K>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const surname = (name: string) => name.replace(/^Dr\.?\s+/i, "");

function Face({ name, className = "" }: { name: string; className?: string }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white ${gradient(name)} ${className}`}>{initials(surname(name)) || "?"}</span>;
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border bg-white p-4 shadow-md sm:p-5">
      <h3 className="font-extrabold text-[#0b1f33]">{title}</h3>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </motion.div>
  );
}

function Text({ label, value, onChange, ...props }: { label: string; value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const id = `s-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-11" {...props} />
    </div>
  );
}

/** A big number you can drag or type. */
function Dial({ label, hint, unit, min, max, value, onChange }: { label: string; hint: string; unit: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <Card title={label} hint={hint}>
      <div className="flex items-baseline gap-2">
        <motion.span key={value} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="origin-left text-4xl font-extrabold text-violet-700 tabular-nums">{value}</motion.span>
        <span className="text-sm font-semibold text-muted-foreground">{unit}</span>
        <Input type="number" aria-label={label} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="ml-auto h-11 w-24" />
      </div>
      <input type="range" aria-label={`${label} slider`} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 h-11 w-full cursor-pointer accent-violet-600" />
    </Card>
  );
}

function Bubble({ children, buttons }: { children: ReactNode; buttons?: string[] }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.85, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} className="max-w-[92%] origin-bottom-left">
      <p className="rounded-2xl rounded-bl-sm bg-white px-3 py-2 text-sm break-words whitespace-pre-line text-slate-800 shadow">{children}</p>
      {buttons && <span className="mt-1 flex flex-wrap gap-1">{buttons.map((b) => <span key={b} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-teal-700 shadow">{b}</span>)}</span>}
    </motion.div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="mx-auto w-fit rounded-full bg-black/10 px-3 py-1 text-center text-xs font-semibold text-slate-700">{children}</p>;

function SaveBar({ label, dirty, save }: { label: string; dirty: boolean; save: () => ReturnType<typeof updateBotSettings> }) {
  const { busy, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" className="h-11 px-6" disabled={busy || !dirty} onClick={() => run(save, "Saved")}>{label}</Button>
      <span className={`flex items-center gap-1 text-sm font-semibold ${dirty ? "text-orange-600" : "text-teal-700"}`}>
        {dirty ? "Not saved yet" : <><Check aria-hidden className="size-4" />All saved</>}
      </span>
    </div>
  );
}

export function SettingsBoard({ slug, facts, profile, rules, doctors, members }: {
  slug: string;
  facts: { country: string; timezone: string; live: boolean };
  profile: Profile; rules: Rules; doctors: SettingsDoctor[]; members: Member[];
}) {
  const [section, setSection] = useState<Section>("clinic");
  const [p, setP] = useState(profile);
  const [r, setR] = useState(rules);
  const [newHours, setNewHours] = useState("");
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setR((old) => ({ ...old, [k]: v }));

  const profileDirty = !same(p, profile);
  const rulesDirty = !same(pick(r, RULE_KEYS), pick(rules, RULE_KEYS));
  const infoDirty = !same(pick(r, INFO_KEYS), pick(rules, INFO_KEYS));
  const unsaved = { clinic: profileDirty, rules: rulesDirty, info: infoDirty, doctors: false, team: false };

  const active = doctors.filter((d) => d.active);
  const doctorName = active[0]?.name ?? "your doctor";
  const hours = [...r.reminderHours].sort((a, b) => b - a);

  function addReminder() {
    const h = Number(newHours);
    if (!h || r.reminderHours.includes(h) || r.reminderHours.length >= 4) return;
    set("reminderHours", [...r.reminderHours, h]);
    setNewHours("");
  }

  const tab = "data-[state=inactive]:hidden space-y-4 outline-none";

  return (
    <CalmMotion>
      <Tabs.Root value={section} onValueChange={(v) => setSection(v as Section)} className="-mx-1 space-y-5 overflow-x-clip px-1">
        <header className="relative isolate overflow-hidden rounded-3xl bg-[#0b1f33] p-5 text-white sm:p-7">
          <motion.span aria-hidden className="absolute -top-24 -left-10 -z-10 size-72 rounded-full bg-teal-400/40 blur-3xl" animate={{ x: [0, 160, 0] }} transition={{ duration: 14, repeat: Infinity }} />
          <motion.span aria-hidden className="absolute -right-10 -bottom-28 -z-10 size-72 rounded-full bg-violet-500/40 blur-3xl" animate={{ x: [0, -160, 0] }} transition={{ duration: 17, repeat: Infinity }} />
          <div className="flex items-center gap-4">
            <Face name={p.name} className="size-14 text-lg ring-4 ring-white/20" />
            <div className="min-w-0">
              <h1 className="text-xs font-bold tracking-[0.25em] text-teal-300 uppercase">Settings</h1>
              <p className="truncate text-2xl font-extrabold tracking-tight sm:text-3xl">{p.name || "Your clinic"}</p>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
            <li className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1">
              <span aria-hidden className={`size-2 rounded-full motion-safe:animate-pulse ${facts.live ? "bg-teal-300" : "bg-amber-300"}`} />
              WhatsApp {facts.live ? "live" : "demo mode"}
            </li>
            <li className="rounded-full bg-white/10 px-3 py-1">{facts.country}</li>
            <li className="rounded-full bg-white/10 px-3 py-1">{facts.timezone}</li>
          </ul>
        </header>

        <Tabs.List aria-label="Settings sections" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {SECTIONS.map(([id, label, Icon, tint], i) => (
            <Tabs.Trigger key={id} value={id} asChild>
              <motion.button initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} whileHover={{ y: -3 }} whileTap={{ scale: 0.96 }}
                className={`relative flex min-h-20 cursor-pointer flex-col items-start justify-between gap-2 rounded-2xl bg-gradient-to-br p-3 text-left font-bold text-[#0b1f33] outline-none focus-visible:ring-4 focus-visible:ring-[#0b1f33] ${tint} ${section === id ? "shadow-xl ring-4 ring-[#0b1f33]" : "opacity-60 saturate-75"}`}>
                <Icon aria-hidden className="size-6" />
                <span className="text-sm leading-tight">{label}</span>
                {unsaved[id] && <span className="absolute top-2 right-2 size-3 rounded-full border-2 border-white bg-orange-500"><span className="sr-only">, not saved yet</span></span>}
              </motion.button>
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <div className={section === "team" ? "" : "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]"}>
          <div className="min-w-0">
            <Tabs.Content value="clinic" forceMount className={tab}>
              <Card title="Clinic details" hint="Patients see these in WhatsApp.">
                <div className="space-y-3">
                  <Text label="Clinic name" value={p.name} onChange={(name) => setP({ ...p, name })} />
                  <Text label="Address" value={p.address} onChange={(address) => setP({ ...p, address })} />
                  <Text label="Phone" value={p.phone} onChange={(phone) => setP({ ...p, phone })} />
                  <p className="text-xs text-muted-foreground">Country, time zone and the WhatsApp connection are managed by FloeAI.</p>
                </div>
              </Card>
              <SaveBar label="Save details" dirty={profileDirty} save={() => updateClinicProfile(slug, p)} />
            </Tabs.Content>

            <Tabs.Content value="rules" forceMount className={tab}>
              <Card title="Reminders" hint="Up to 4, sent before each appointment.">
                <ul className="flex flex-wrap gap-2">
                  {hours.length === 0 && <li className="text-sm text-muted-foreground">No reminders will be sent.</li>}
                  {hours.map((h) => (
                    <motion.li key={h} layout initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex items-center gap-1 rounded-full bg-gradient-to-br from-violet-200 to-fuchsia-300 py-1 pr-1 pl-3 font-bold text-[#0b1f33]">
                      <BellRing aria-hidden className="size-4" />{h}h before
                      <button type="button" aria-label={`Remove ${h} hour reminder`} onClick={() => set("reminderHours", r.reminderHours.filter((x) => x !== h))} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-white/60">
                        <X aria-hidden className="size-4" />
                      </button>
                    </motion.li>
                  ))}
                </ul>
                {r.reminderHours.length < 4 && (
                  <div className="mt-3 flex gap-2">
                    <Input type="number" min={0.25} max={168} step={0.25} aria-label="Add a reminder, hours before" placeholder="Hours before" value={newHours}
                      onChange={(e) => setNewHours(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addReminder())} className="h-11 w-36" />
                    <Button type="button" variant="outline" className="h-11" onClick={addReminder}><Plus aria-hidden className="size-4" />Add reminder</Button>
                  </div>
                )}
              </Card>
              <Dial label="Patients offered each freed time" hint="Each offer is a paid message." unit="patients" min={1} max={50} value={r.maxRecipients} onChange={(v) => set("maxRecipients", v)} />
              <Dial label="Stop offering a freed time (minutes before)" hint="Too close to the start, it is not offered." unit="minutes" min={0} max={1440} value={r.cutoffMinutes} onChange={(v) => set("cutoffMinutes", v)} />
              <Dial label="Days bookable ahead" hint="How far into the future patients can book." unit="days" min={1} max={60} value={r.horizonDays} onChange={(v) => set("horizonDays", v)} />
              <Dial label="Days to keep chat messages" hint="Older messages are deleted." unit="days" min={30} max={3650} value={r.retentionDays} onChange={(v) => set("retentionDays", v)} />
              <SaveBar label="Save booking rules" dirty={rulesDirty} save={() => updateBotSettings(slug, { ...rules, ...pick(r, RULE_KEYS) })} />
            </Tabs.Content>

            <Tabs.Content value="info" forceMount className={tab}>
              <Card title="What patients see under “Clinic info”" hint="Watch the phone as you type. Empty lines are left out.">
                <div className="space-y-3">
                  <Text label="Opening hours" value={r.openingHours} onChange={(v) => set("openingHours", v)} />
                  <Text label="Parking" value={r.parking} onChange={(v) => set("parking", v)} />
                  <Text label="Fees" value={r.fees} onChange={(v) => set("fees", v)} />
                  <Text label="Website" value={r.website} onChange={(v) => set("website", v)} />
                </div>
              </Card>
              <SaveBar label="Save patient info" dirty={infoDirty} save={() => updateBotSettings(slug, { ...rules, ...pick(r, INFO_KEYS) })} />
            </Tabs.Content>

            <Tabs.Content value="doctors" forceMount className={tab}>
              <p className="text-sm text-muted-foreground">Working hours are set on the <Link href={`/c/${slug}/shifts`} className="font-semibold underline">Shifts</Link> tab.</p>
              {doctors.map((d, i) => (
                <motion.div key={d.id} role="group" aria-label={d.name} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="overflow-hidden rounded-2xl border bg-white shadow-md">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
                      <Face name={d.name} className={`size-12 ${d.active ? "" : "grayscale"}`} />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate font-extrabold text-[#0b1f33]">{d.name}</span>
                        <span className="text-xs text-muted-foreground">{d.specialty || "Doctor"} · {d.slotMinutes} min visits</span>
                      </span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${d.active ? "bg-teal-100 text-teal-900" : "bg-slate-200 text-slate-700"}`}>{d.active ? "Taking bookings" : "Not taking bookings"}</span>
                    </summary>
                    <div className="space-y-5 border-t p-4">
                      <DoctorForm slug={slug} doctor={d} />
                      <div className="space-y-2">
                        <h4 className="font-bold">Time off</h4>
                        <ul className="space-y-2 text-sm">
                          {d.timeOff.map((t) => (
                            <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2">
                              <CalendarDays aria-hidden className="size-4 text-amber-700" />{t.from} to {t.to}
                              {t.reason && <span className="text-muted-foreground">({t.reason})</span>}
                              <span className="ml-auto"><RemoveButton slug={slug} kind="timeOff" id={t.id} confirm="Remove this time off?" /></span>
                            </li>
                          ))}
                        </ul>
                        <TimeOffForm slug={slug} doctorId={d.id} />
                      </div>
                    </div>
                  </details>
                </motion.div>
              ))}
              <div role="group" aria-label="Add a doctor" className="rounded-2xl border-2 border-dashed p-4">
                <h3 className="mb-2 font-extrabold text-[#0b1f33]">Add a doctor</h3>
                <DoctorForm slug={slug} />
                <p className="mt-2 text-xs text-muted-foreground">Then set their working hours on the Shifts tab.</p>
              </div>
            </Tabs.Content>

            <Tabs.Content value="team" forceMount className={tab}>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((m, i) => (
                  <motion.li key={m.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.06 }} className="flex flex-col items-center gap-2 rounded-2xl border bg-white p-4 text-center shadow-md">
                    <Face name={m.email} className="size-16 text-xl" />
                    <span className="max-w-full font-semibold break-all text-[#0b1f33]">{m.email}</span>
                    {m.you ? <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-900">You</span> : <RemoveButton slug={slug} kind="staff" id={m.id} confirm={`Remove ${m.email}’s access?`} />}
                  </motion.li>
                ))}
              </ul>
              <Card title="Invite someone" hint="They get the same access as everyone else.">
                <InviteForm slug={slug} />
              </Card>
            </Tabs.Content>
          </div>

          {section !== "team" && (
            <aside aria-label="Patient preview" className="rounded-[2.5rem] border-8 border-[#0b1f33] bg-[#e7ded3] shadow-2xl lg:sticky lg:top-20">
              <div className="flex items-center gap-2 rounded-t-[2rem] bg-teal-800 px-4 py-3 text-white">
                <Face name={p.name} className="size-9 text-xs" />
                <p className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold">{p.name || "Your clinic"}</span>
                  <span className="text-xs text-teal-100">Example of what patients see</span>
                </p>
              </div>
              <div className="max-h-[28rem] space-y-3 overflow-y-auto p-3">
                {unsaved[section] && <p className="mx-auto w-fit rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white">Not saved yet</p>}
                {(section === "clinic" || section === "info") && (
                  <>
                    <p className="ml-auto w-fit rounded-2xl rounded-br-sm bg-[#d9fdd3] px-3 py-2 text-sm text-slate-800 shadow">Clinic info</p>
                    <Bubble>{infoText(p.name, { address: p.address, phone: p.phone, opening_hours: r.openingHours, parking: r.parking, fees: r.fees, website: r.website })}</Bubble>
                  </>
                )}
                {section === "rules" && (
                  <>
                    {hours.map((h) => (
                      <div key={h} className="space-y-1">
                        <Note>{h} hours before</Note>
                        <Bubble buttons={["Confirm", "Cancel", "Reschedule"]}>{templateText("reminder", ["Sam", doctorName, "Tue 5 Jan", "10:00 am"])}</Bubble>
                      </div>
                    ))}
                    <Note><Hourglass aria-hidden className="mr-1 inline size-3" />Freed time: up to {r.maxRecipients} patients, only if more than {r.cutoffMinutes} minutes away</Note>
                    <Bubble buttons={["YES, book it"]}>{templateText("waitlist_offer", [doctorName, "Tue 5 Jan", "10:00 am"])}</Bubble>
                    <Note><MessagesSquare aria-hidden className="mr-1 inline size-3" />Booking open {r.horizonDays} days ahead</Note>
                  </>
                )}
                {section === "doctors" && (
                  <>
                    <Note>Doctors patients can book</Note>
                    {active.length === 0 && <Bubble>No doctors are taking bookings.</Bubble>}
                    <ul className="space-y-2">
                      {active.map((d) => (
                        <motion.li key={d.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 rounded-xl bg-white p-2 shadow">
                          <Face name={d.name} className="size-8 text-xs" />
                          <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-bold text-slate-800">{d.name}</span><span className="text-xs text-slate-500">{d.specialty}</span></span>
                        </motion.li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
      </Tabs.Root>
    </CalmMotion>
  );
}
