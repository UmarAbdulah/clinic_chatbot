import Link from "next/link";
import { ArrowLeft, CalendarClock, MessageCircle, Phone } from "lucide-react";
import { notFound } from "next/navigation";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { patientDetail } from "@/lib/dashboard/patients";
import { thread } from "@/lib/dashboard/conversations";
import { audit } from "@/lib/privacy";
import { formatInTimeZone } from "date-fns-tz";
import { story } from "@/lib/dashboard/patient-view";
import { formatSlot } from "@/lib/time";
import { MessageList } from "@/components/chat/message-list";
import { Consent, gradient, initials } from "@/components/patients/shared";
import { Story } from "@/components/patients/story";
import { Button } from "@/components/ui/button";
import { DeletePatient } from "./delete-patient";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PatientPage({ params }: PageProps<"/c/[slug]/patients/[id]">) {
  const { slug, id } = await params;
  const { user, clinic, role } = await requireClinicMember(slug);
  if (!UUID.test(id)) notFound();
  const data = await asUser(user.id, async (tx) => {
    const detail = await patientDetail(tx, clinic.id, id);
    if (!detail) return null;
    await audit(tx, { clinicId: clinic.id, userId: user.id, action: "view_patient", target: id });
    const chat = await thread(tx, clinic.id, detail.patient.contact_id);
    return { ...detail, messages: chat?.messages ?? [] };
  });
  if (!data) notFound();
  const { patient, appointments, family, messages } = data;
  const consent = patient.opted_out
    ? "Opted out — no WhatsApp messages are sent"
    : patient.wa_consent
      ? `Agreed to WhatsApp messages (${patient.wa_consent_source === "staff_ticked" ? "confirmed by staff" : "messaged the clinic"}${patient.wa_consent_at ? `, ${formatSlot(patient.wa_consent_at, clinic.timezone)}` : ""})`
      : "No WhatsApp consent — no messages are sent";

  const now = new Date();
  const local = (at: Date, format: string) => formatInTimeZone(at, clinic.timezone, format);
  const visits = appointments.map((a) => ({
    id: a.id as string, at: (a.starts_at as Date).toISOString(), status: a.status, doctor: a.doctor as string, upcoming: a.starts_at >= now,
    day: local(a.starts_at, "EEE d MMM yyyy"), weekday: local(a.starts_at, "EEE"), date: local(a.starts_at, "d"), month: local(a.starts_at, "MMM"), year: local(a.starts_at, "yyyy"), time: local(a.starts_at, "h:mm aaa"),
  }));
  const s = story(visits, now);
  const first = visits.at(-1);
  const sentence = !first ? "No visits yet." : [
    `First visit ${local(new Date(first.at), "MMMM yyyy")}.`,
    s.lastSeen ? `Last seen ${s.lastSeen.day}.` : "",
    s.next ? `Next: ${s.next.day} at ${s.next.time} with ${s.next.doctor}.` : "Nothing booked ahead.",
  ].filter(Boolean).join(" ");

  const due = s.counts.completed + s.counts.no_show;
  const turnedUp = due ? Math.round((s.counts.completed / due) * 100) : null;
  const tile = "rounded-3xl border border-white/10 bg-white/5 p-4 backdrop-blur";

  return (
    <div className="-m-4 md:-m-8">
      <header className="relative overflow-hidden bg-[#0b1f33] px-4 pt-4 pb-6 text-white md:px-8">
        <div aria-hidden className={`pointer-events-none absolute -top-32 -left-16 size-96 rounded-full bg-gradient-to-br opacity-30 blur-3xl ${gradient(patient.name)}`} />
        <div aria-hidden className="pointer-events-none absolute -right-20 -bottom-40 size-96 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative space-y-4">
          <Link href={`/c/${slug}/patients`} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-sm text-slate-200 transition hover:-translate-x-0.5 hover:border-teal-300">
            <ArrowLeft aria-hidden className="size-3.5" /> Patients
          </Link>
          <div className="flex flex-wrap items-center gap-5">
            <span aria-hidden className={`flex size-24 animate-in items-center justify-center rounded-[1.75rem] bg-gradient-to-br text-3xl font-bold shadow-2xl ring-4 ring-white/15 duration-500 zoom-in-50 spin-in-6 motion-reduce:animate-none ${gradient(patient.name)}`}>{initials(patient.name)}</span>
            <div className="min-w-0 flex-1 basis-56 space-y-1.5">
              <h1 className="text-4xl font-semibold tracking-[-0.035em] max-md:text-3xl">{patient.name}</h1>
              <p className="flex flex-wrap items-center gap-2">
                {patient.phone.startsWith("+") ? (
                  <a href={`tel:${patient.phone}`} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold tabular-nums transition hover:bg-teal-300 hover:text-slate-900">
                    <Phone aria-hidden className="size-3.5" /> {patient.phone}
                  </a>
                ) : <span className="text-sm text-slate-300">No phone number</span>}
                <Consent optedOut={patient.opted_out} consent={patient.wa_consent} />
              </p>
              <p className="text-xs text-slate-400">{consent}</p>
            </div>
            {role === "owner" && (
              <div className="flex gap-2 self-start">
                {/* A file download, so a plain link rather than page navigation. */}
                <Button asChild variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"><a href={`/c/${slug}/patients/${id}/export`} download>Export data</a></Button>
                <DeletePatient slug={slug} id={id} name={patient.name} />
              </div>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div data-testid="next-visit" className={`flex items-center gap-4 rounded-3xl p-4 ${s.next ? "bg-gradient-to-r from-teal-300 to-cyan-300 text-slate-900" : "border border-dashed border-white/20"}`}>
              {s.next ? (
                <>
                  <span className="flex w-20 shrink-0 flex-col items-center rounded-2xl bg-white py-2 leading-none shadow-lg">
                    <span className="text-3xl font-bold tabular-nums">{s.next.date}</span>
                    <span className="mt-1 text-xs font-bold text-teal-700 uppercase">{s.next.month}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold tracking-wider uppercase opacity-70">Next visit</span>
                    <span className="block text-2xl font-semibold tracking-[-0.02em]">{s.next.weekday} at {s.next.time}</span>
                    <span className="block truncate text-sm">{s.next.doctor}</span>
                  </span>
                </>
              ) : (
                <>
                  <CalendarClock aria-hidden className="size-8 shrink-0 text-slate-400" />
                  <span className="text-sm text-slate-300"><b className="block text-lg text-white">Nothing booked ahead</b>
                    {s.lastSeen ? `Last seen ${s.lastSeen.day}.` : "They have not visited yet."}</span>
                </>
              )}
            </div>

            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
              <div data-testid="turned-up" className={`${tile} flex flex-col items-center justify-center`}>
                <span className="relative flex size-20 items-center justify-center">
                  <svg aria-hidden viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="3.5">
                    <circle cx="18" cy="18" r="15.9" stroke="rgb(255 255 255 / 0.12)" />
                    {turnedUp !== null && <circle cx="18" cy="18" r="15.9" stroke="#4ade80" strokeLinecap="round" pathLength="100" strokeDasharray={`${turnedUp} 100`} />}
                  </svg>
                  <b className="text-lg tabular-nums">{turnedUp === null ? "–" : `${turnedUp}%`}</b>
                </span>
                <span className="mt-1 text-xs text-slate-400">turned up</span>
              </div>
              <dl className={`${tile} flex flex-col justify-center gap-1 text-sm`}>
                {([["Attended", s.counts.completed, "bg-green-400"], ["Missed", s.counts.no_show, "bg-orange-400"], ["Cancelled", s.counts.cancelled, "bg-red-400"]] as const).map(([label, value, dot]) => (
                  <div key={label} className="flex items-center gap-2">
                    <span aria-hidden className={`size-2 rounded-full ${dot}`} />
                    <dt className="flex-1 text-slate-300">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <p className="text-sm text-slate-300">{sentence}</p>
          {family.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              Same phone:
              {family.map((f) => (
                <Link key={f.id} prefetch={false} href={`/c/${slug}/patients/${f.id}`} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 py-1.5 pr-4 pl-1.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-teal-300 hover:bg-white/10">
                  <span aria-hidden className={`flex size-8 items-center justify-center rounded-xl bg-gradient-to-br text-xs font-bold ${gradient(f.name)}`}>{initials(f.name)}</span>
                  {f.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="grid items-start gap-6 p-4 md:px-8 md:pb-8 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-2 text-lg font-semibold">Their story</h2>
          <Story key={patient.id} visits={visits} />
        </section>
        <section className="min-w-0 overflow-hidden rounded-3xl border bg-card shadow-sm">
          <div className="flex items-center gap-3 bg-gradient-to-r from-emerald-600 to-teal-600 p-4 text-white">
            <span aria-hidden className="flex size-10 items-center justify-center rounded-2xl bg-white/20"><MessageCircle className="size-5" /></span>
            <div>
              <h2 className="font-semibold">Messages with this phone number</h2>
              <p className="text-xs text-emerald-50">{family.length > 0 ? `Shared by ${family.length + 1} people, so a message may be about any of them.` : "The WhatsApp chat with the clinic."}</p>
            </div>
          </div>
          <div className="max-h-[28rem] overflow-y-auto bg-[#efeae2] p-3">
            {messages.length === 0 ? <p className="py-6 text-center text-sm text-slate-600">No messages yet.</p> : <MessageList messages={messages} perspective="clinic" />}
          </div>
        </section>
      </div>
    </div>
  );
}
