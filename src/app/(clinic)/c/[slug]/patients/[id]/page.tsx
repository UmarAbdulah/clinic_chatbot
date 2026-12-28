import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { patientDetail } from "@/lib/dashboard/patients";
import { thread } from "@/lib/dashboard/conversations";
import { audit } from "@/lib/privacy";
import { formatSlot } from "@/lib/time";
import { MessageList } from "@/components/chat/message-list";
import { StatusBadge } from "@/components/schedule/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/c/${slug}/patients`} className="text-sm text-muted-foreground underline">← Patients</Link>
          <h1 className="text-2xl font-semibold">{patient.name}</h1>
          <p className="text-sm text-muted-foreground">{patient.phone}</p>
          <p className="text-sm">{consent}</p>
          {family.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Same phone:{" "}
              {family.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ", "}
                  <Link prefetch={false} className="underline" href={`/c/${slug}/patients/${f.id}`}>{f.name}</Link>
                </span>
              ))}
            </p>
          )}
        </div>
        {role === "owner" && (
          <div className="flex gap-2">
            {/* A file download, so a plain link rather than page navigation. */}
            <Button asChild variant="outline"><a href={`/c/${slug}/patients/${id}/export`} download>Export data</a></Button>
            <DeletePatient slug={slug} id={id} name={patient.name} />
          </div>
        )}
      </div>

      <section>
        <h2 className="mb-2 font-medium">Appointments</h2>
        {appointments.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>When</TableHead><TableHead>Doctor</TableHead><TableHead>Status</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {appointments.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{formatSlot(a.starts_at, clinic.timezone)}</TableCell>
                  <TableCell>{a.doctor}</TableCell>
                  <TableCell><StatusBadge status={a.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-medium">Messages with this phone number</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : (
          <div className="max-h-96 max-w-lg overflow-y-auto rounded-xl bg-[#efeae2] p-3">
            <MessageList messages={messages} perspective="clinic" />
          </div>
        )}
      </section>
    </div>
  );
}
