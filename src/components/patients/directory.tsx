"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Phone, Search, X } from "lucide-react";
import { CalmMotion } from "@/components/motion";
import { highlight } from "@/lib/dashboard/patient-view";
import { Consent, DOT, initials } from "./shared";

export type Household = {
  contactId: string; phone: string; consent: boolean; optedOut: boolean;
  people: { id: string; name: string; relation: string; note: string; upcoming: boolean; dots: { status: string; label: string }[] }[];
};

function Marked({ text, term }: { text: string; term: string }) {
  return <>{highlight(text, term).map((p, i) => (p.hit ? <mark key={i} className="rounded-sm bg-teal-200 text-inherit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

export function Directory({ slug, term, households }: { slug: string; term: string; households: Household[] }) {
  const router = useRouter();
  const [value, setValue] = useState(term);
  const [searching, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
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
    const first = households[0]?.people[0];
    if (value === term && term && first) router.push(`/c/${slug}/patients/${first.id}`);
    else start(() => router.replace(url(value)));
  };
  const one = !!term && households.length === 1;

  return (
    <CalmMotion>
      <div className="-m-4 overflow-x-clip md:-m-8">
        <header className="bg-[#0b1f33] px-4 pt-5 pb-3 text-white md:px-8">
          <h1 className="text-2xl font-semibold tracking-[-0.025em]">Patients</h1>
          <p className="text-sm text-slate-400">Who is calling? Type a name or any part of their number.</p>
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
            {searching ? "Looking…" : term ? `${households.length} ${households.length === 1 ? "match" : "matches"}${households.length ? ". Press Enter to open the first." : ""}` : ""}
          </p>
        </header>

        <div className="p-4 md:px-8 md:pb-8">
          {households.length === 0 && (
            <p className="py-10 text-center text-muted-foreground">{term ? "No patients match that. Try the last few digits of their number." : "No patients yet."}</p>
          )}
          <ul className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            <AnimatePresence initial mode="popLayout">
              {households.map((h, i) => (
                <motion.li key={h.contactId} data-testid="household" layout="position" initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.04, 0.4) } }} exit={{ opacity: 0, scale: 0.96 }}
                  className={`rounded-2xl border bg-card p-3 transition-shadow hover:shadow-md ${one ? "border-teal-400 shadow-[0_0_0_4px_rgb(45_212_191/0.2)]" : ""}`}>
                  <p className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
                    <span className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                      <Phone aria-hidden className="size-4 text-primary" /> <span><Marked text={h.phone} term={term} /></span>
                    </span>
                    <Consent optedOut={h.optedOut} consent={h.consent} />
                  </p>
                  <ul className="relative space-y-1">
                    {/* One line joins everyone who shares the number. */}
                    {h.people.length > 1 && <span aria-hidden className="absolute top-6 bottom-6 left-[1.6rem] w-px bg-teal-300" />}
                    {h.people.map((p) => (
                      <li key={p.id}>
                        <Link prefetch={false} href={`/c/${slug}/patients/${p.id}`} className="group relative flex items-center gap-3 rounded-xl p-2 outline-none transition hover:translate-x-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                          <span aria-hidden className="z-10 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0b1f33] text-xs font-bold text-teal-300 ring-2 ring-card group-hover:ring-teal-300">{initials(p.name)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">
                              <Marked text={p.name} term={term} />
                              {p.relation !== "self" && <span className="font-normal text-muted-foreground"> · {p.relation}</span>}
                            </span>
                            <span className={`block truncate text-xs ${p.upcoming ? "font-medium text-teal-700" : "text-muted-foreground"}`}>{p.note}</span>
                          </span>
                          <span className="flex shrink-0 gap-1">
                            {p.dots.map((d, n) => <span key={n} title={d.label} className={`size-2 rounded-full ${DOT[d.status]}`} />)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      </div>
    </CalmMotion>
  );
}
