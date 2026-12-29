import Link from "next/link";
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
import { Consent, initials } from "@/components/patients/shared";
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
    day: local(a.starts_at, "EEE d MMM yyyy"), time: local(a.starts_at, "h:mm aaa"),
  }));
  const s = story(visits, now);
  const first = visits.at(-1);
  const sentence = !first ? "No visits yet." : [
    `First visit ${local(new Date(first.at), "MMMM yyyy")}.`,
    s.lastSeen ? `Last seen ${s.lastSeen.day}.` : "",
    s.next ? `Next: ${s.next.day} at ${s.next.time} with ${s.next.doctor}.` : "Nothing booked ahead.",
  ].filter(Boolean).join(" ");

  return (
    <div className="-m-4 md:-m-8">
      <header className="space-y-3 bg-[#0b1f33] px-4 py-5 text-white md:px-8">
        <Link href={`/c/${slug}/patients`} className="text-sm text-slate-300 underline-offset-4 hover:underline">← Patients</Link>
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden className="flex size-16 items-center justify-center rounded-full border-2 border-teal-300 text-xl font-bold text-teal-300">{initials(patient.name)}</span>
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="text-2xl font-semibold tracking-[-0.025em]">{patient.name}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
              <span className="tabular-nums">{patient.phone}</span>
              <Consent optedOut={patient.opted_out} consent={patient.wa_consent} />
            </p>
            <p className="text-xs text-slate-400">{consent}</p>
          </div>
          {role === "owner" && (
            <div className="flex gap-2">
              {/* A file download, so a plain link rather than page navigation. */}
              <Button asChild variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"><a href={`/c/${slug}/patients/${id}/export`} download>Export data</a></Button>
              <DeletePatient slug={slug} id={id} name={patient.name} />
            </div>
          )}
        </div>
        <p className="text-base text-slate-100">{sentence}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <p className="flex gap-4 text-xs text-slate-400">
            <span><b className="text-lg text-green-300">{s.counts.completed}</b> attended</span>
            <span><b className="text-lg text-orange-300">{s.counts.no_show}</b> missed</span>
            <span><b className="text-lg text-red-400">{s.counts.cancelled}</b> cancelled</span>
          </p>
          {family.length > 0 && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              Same phone:
              {family.map((f) => (
                <Link key={f.id} prefetch={false} href={`/c/${slug}/patients/${f.id}`} className="flex items-center gap-1.5 rounded-full border border-white/15 py-1 pr-3 pl-1 text-sm text-white transition hover:-translate-y-0.5 hover:border-teal-300">
                  <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-teal-300 text-[0.65rem] font-bold text-slate-900">{initials(f.name)}</span>
                  {f.name}
                </Link>
              ))}
            </p>
          )}
        </div>
      </header>

      <div className="grid items-start gap-6 p-4 md:px-8 md:pb-8 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-2 font-semibold">Their story</h2>
          <Story key={patient.id} visits={visits} />
        </section>
        <section className="min-w-0 rounded-2xl border bg-card p-3">
          <h2 className="font-semibold">Messages with this phone number</h2>
          {family.length > 0 && <p className="text-xs text-muted-foreground">Shared by {family.length + 1} people, so a message may be about any of them.</p>}
          {messages.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">None.</p>
          ) : (
            <div className="mt-2 max-h-[28rem] overflow-y-auto rounded-xl bg-[#efeae2] p-3">
              <MessageList messages={messages} perspective="clinic" />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
