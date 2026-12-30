import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { currentRates } from "@/lib/dashboard/admin-view";
import { RateForm } from "../forms";

const TILES = [
  ["service", "Service", "Replies to patients", "from-teal-300 to-cyan-400"],
  ["utility", "Utility", "Reminders and offers", "from-violet-300 to-fuchsia-400"],
  ["marketing", "Marketing", "Promotional messages", "from-amber-200 to-orange-400"],
] as const;

export default async function RatesPage() {
  const admin = await requirePlatformAdmin();
  const rates = await asUser(admin.id, (tx) => tx<{ id: string; category: string; usd: number; since: string }[]>`
    select id, category, usd_per_message::float8 as usd, to_char(effective_from, 'YYYY-MM-DD') as since
    from message_rates order by effective_from desc, category`);
  const today = new Date().toISOString().slice(0, 10);
  const current = currentRates([...rates], today);

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-[#0b1f33] p-5 text-white sm:p-7">
        <h1 className="text-4xl font-extrabold tracking-tight">Message rates</h1>
        <p className="mt-1 max-w-xl text-sm text-slate-300">Meta’s approximate price per delivered message, used only for cost estimates. A month uses the rate in force on its first day.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {TILES.map(([key, label, what, tint]) => (
            <section key={key} aria-label={label} className={`rounded-2xl bg-gradient-to-br p-4 text-[#0b1f33] transition hover:-translate-y-1 motion-reduce:transform-none ${tint}`}>
              <h2 className="text-sm font-extrabold uppercase">{label}</h2>
              <p className="text-4xl font-extrabold tabular-nums">{current[key] ? `$${current[key].usd}` : "Not set"}</p>
              <p className="text-xs font-semibold">{what}{current[key] && ` · since ${current[key].since}`}</p>
            </section>
          ))}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="rounded-3xl border bg-white p-4 shadow-md">
          <h2 className="mb-3 text-lg font-extrabold text-[#0b1f33]">Add a price</h2>
          <RateForm today={today} />
        </div>
        <ol className="relative space-y-3 border-l-4 border-teal-200 pl-4">
          {rates.map((r) => (
            <li key={r.id} className="relative flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-3 shadow-sm">
              <span aria-hidden className="absolute top-1/2 -left-[1.6rem] size-3 -translate-y-1/2 rounded-full bg-teal-500 ring-4 ring-[#f4f7fb]" />
              <span className="font-bold text-[#0b1f33] capitalize">{r.category}</span>
              <span className="text-lg font-extrabold tabular-nums">${r.usd}</span>
              <span className="ml-auto text-sm text-muted-foreground tabular-nums">from {r.since}</span>
              {r.since > today && <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">Scheduled</span>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
