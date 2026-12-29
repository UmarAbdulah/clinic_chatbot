"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { BellOff, CalendarClock, Phone, Search, UsersRound, X, Contact } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { highlight } from "@/lib/dashboard/patient-view";
import { Consent, DOT, gradient, initials } from "./shared";

export type Household = {
  contactId: string; phone: string; consent: boolean; optedOut: boolean;
  people: { id: string; name: string; relation: string; note: string; next: { date: string; month: string; when: string; doctor: string } | null; dots: { status: string; label: string }[] }[];
};

function Marked({ text, term }: { text: string; term: string }) {
  return <>{highlight(text, term).map((p, i) => (p.hit ? <mark key={i} className="rounded-sm bg-teal-200 text-inherit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

const FILTERS = [
  { key: "all", label: "Phone numbers", icon: Contact, tint: "text-sky-300", test: () => true },
  { key: "coming", label: "Coming up", icon: CalendarClock, tint: "text-teal-300", test: (h: Household) => h.people.some((p) => p.next) },
  { key: "families", label: "Families", icon: UsersRound, tint: "text-violet-300", test: (h: Household) => h.people.length > 1 },
  { key: "quiet", label: "Can’t WhatsApp", icon: BellOff, tint: "text-orange-300", test: (h: Household) => h.optedOut || !h.consent },
];

export function Directory({ slug, term, households }: { slug: string; term: string; households: Household[] }) {
  const router = useRouter();
  const [value, setValue] = useState(term);
  const [searching, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState("all");
  const shown = households.filter(FILTERS.find((f) => f.key === filter)!.test);
  const url = (q: string) => `/c/${slug}/patients${q ? `?q=${encodeURIComponent(q)}` : ""}`;

  // Search as they type, once they pause.
  useEffect(() => {
    if (value === term) return;
    const wait = setTimeout(() => start(() => router.replace(`/c/${slug}/patients${value ? `?q=${encodeURIComponent(value)}` : ""}`)), 250);
    return () => clearTimeout(wait);
  }, [value, term, slug, router]);

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    const jump = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener("keydown", jump);
    return () => window.removeEventListener("keydown", jump);
  }, []);

  const open = () => {
    const first = shown[0]?.people[0];
    if (value === term && term && first) router.push(`/c/${slug}/patients/${first.id}`);
    else start(() => router.replace(url(value)));
  };
  const one = !!term && shown.length === 1;

  return (
    <CalmMotion>
      <div className="-m-4 overflow-x-clip md:-m-8">
        <header className="relative overflow-hidden bg-[#0b1f33] px-4 pt-6 pb-4 text-white md:px-8">
          <div aria-hidden className="pointer-events-none absolute -top-24 right-10 size-72 rounded-full bg-teal-400/20 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="relative">
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Patients</h1>
          <p className="text-sm text-slate-300">Who is calling? Type a name or any part of their number.</p>
          <form role="search" onSubmit={(e) => { e.preventDefault(); open(); }} className="relative mt-3 max-w-xl">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-teal-300" />
            <input ref={box} type="search" name="q" autoFocus autoComplete="off" value={value} onChange={(e) => setValue(e.target.value.slice(0, 100))}
              onKeyDown={(e) => e.key === "Escape" && setValue("")} aria-label="Search patients" placeholder="Name or phone number"
              className="h-14 w-full rounded-2xl border border-white/15 bg-white/10 pr-12 pl-12 text-lg text-white outline-none placeholder:text-slate-400 focus-visible:border-teal-300 focus-visible:ring-4 focus-visible:ring-teal-300/25 [&::-webkit-search-cancel-button]:hidden" />
            {value && (
              <button type="button" aria-label="Clear search" onClick={() => { setValue(""); box.current?.focus(); }} className="absolute top-1/2 right-3 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-300 hover:text-white">
                <X aria-hidden className="size-4" />
              </button>
            )}
          </form>
          {/* The line comes alive while it looks. */}
          <svg aria-hidden viewBox="0 0 600 24" preserveAspectRatio="none" className="mt-2 h-6 w-full max-w-xl" fill="none">
            <path d="M0 12H600" stroke="#345069" strokeWidth="1.5" />
            <path d="M0 12H230L245 12L255 4L268 21L280 8L290 12H600" pathLength="1000" stroke="#5eead4" strokeWidth="2" strokeDasharray="90 910"
              className={`motion-reduce:hidden ${searching ? "animate-[runline_0.9s_linear_infinite]" : "animate-[runline_6s_linear_infinite]"}`} />
          </svg>
          <p aria-live="polite" className="text-xs text-slate-400">
            {searching ? "Looking…" : term ? `${shown.length} ${shown.length === 1 ? "match" : "matches"}${shown.length ? ". Press Enter to open the first." : ""}` : ""}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key ? "all" : f.key)}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left outline-none backdrop-blur transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-teal-300 ${filter === f.key ? "border-teal-300 bg-white/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                <f.icon aria-hidden className={`size-5 shrink-0 ${f.tint}`} />
                <span>
                  <span className="block text-2xl leading-none font-semibold tabular-nums">{households.filter(f.test).length}</span>
                  <span className="text-xs text-slate-300">{f.label}</span>
                </span>
              </button>
            ))}
          </div>
          </div>
        </header>

        <div className="p-4 md:px-8 md:pb-8">
          {households.length >= 50 && <p className="mb-3 text-sm text-muted-foreground">Showing the first 50 phone numbers, and the counts above cover only these. Search to find anyone else.</p>}
          {shown.length === 0 && (
            <p className="py-10 text-center text-muted-foreground">
              {term ? "No patients match that. Try the last few digits of their number." : households.length ? "Nobody in this group." : "No patients yet."}
            </p>
          )}
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence initial mode="popLayout">
              {shown.map((h, i) => (
                <motion.li key={h.contactId} data-testid="household" layout="position" initial={{ opacity: 0, y: 24, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: { delay: Math.min(i * 0.05, 0.5) } }} exit={{ opacity: 0, scale: 0.94 }} whileHover={{ y: -4 }}
                  className={`flex flex-col overflow-hidden rounded-3xl border bg-card shadow-sm transition-shadow hover:shadow-xl ${one ? "border-teal-400 shadow-[0_0_0_4px_rgb(45_212_191/0.25)]" : ""}`}>
                  <span aria-hidden className={`h-1.5 bg-gradient-to-r ${gradient(h.people[0].name)}`} />
                  <ul className="flex-1 divide-y px-2 pt-2">
                    {h.people.map((p) => (
                      <li key={p.id}>
                        <Link prefetch={false} href={`/c/${slug}/patients/${p.id}`} className="group block rounded-2xl p-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                          <span className="flex items-center gap-3">
                            <span aria-hidden className={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-lg font-bold text-white shadow-md transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none ${gradient(p.name)}`}>{initials(p.name)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-lg font-semibold tracking-[-0.01em] group-hover:text-primary">
                                <Marked text={p.name} term={term} />
                              </span>
                              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                {p.relation !== "self" && <span className="rounded-full bg-violet-100 px-1.5 font-semibold text-violet-800 capitalize">{p.relation}</span>}
                                <span className="truncate">{p.note}</span>
                              </span>
                              <span className="mt-1.5 flex gap-1">
                                {p.dots.map((d, n) => <span key={n} title={d.label} className={`h-1.5 w-5 rounded-full ${DOT[d.status]}`} />)}
                              </span>
                            </span>
                          </span>
                          {p.next && (
                            <span className="mt-2 flex items-center gap-3 rounded-2xl bg-teal-50 p-2 pr-3">
                              <span className="flex w-12 flex-col items-center rounded-xl bg-white py-1 leading-none shadow-sm">
                                <span className="text-lg font-bold text-teal-800 tabular-nums">{p.next.date}</span>
                                <span className="text-[0.65rem] font-semibold text-teal-600 uppercase">{p.next.month}</span>
                              </span>
                              <span className="min-w-0 text-xs text-teal-900">
                                <span className="block font-semibold">Next: {p.next.when}</span>
                                <span className="block truncate">{p.next.doctor}</span>
                              </span>
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t bg-muted/50 px-4 py-2.5">
                    <span className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                      <Phone aria-hidden className="size-4 text-primary" /> <span><Marked text={h.phone} term={term} /></span>
                    </span>
                    <Consent optedOut={h.optedOut} consent={h.consent} />
                  </p>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      </div>
    </CalmMotion>
  );
}
