import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { formatDay, formatSlot } from "@/lib/time";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RemoveButton } from "./remove-button";

export default async function WaitlistPage({ params }: PageProps<"/c/[slug]/waitlist">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  const now = new Date();
  const { entries, offers } = await asUser(user.id, async (tx) => ({
    entries: await tx`
      select w.id, p.name as patient, c.phone, d.name as doctor, w.specialty, to_char(w.preferred_date, 'YYYY-MM-DD') as day, w.created_at
      from waitlist_entries w join patients p on p.id = w.patient_id join contacts c on c.id = p.contact_id
      left join doctors d on d.id = w.doctor_id
      where w.clinic_id = ${clinic.id} and w.status = 'waiting' and not p.deleted
      order by w.created_at`,
    offers: await tx`
      select o.id, o.starts_at, o.status, d.name as doctor,
        coalesce(json_agg(json_build_object(
          'name', p.name, 'sent', r.sent_at is not null, 'response', r.response) order by w.created_at)
          filter (where r.id is not null), '[]') as recipients
      from slot_offers o join doctors d on d.id = o.doctor_id
      left join slot_offer_recipients r on r.offer_id = o.id
      left join waitlist_entries w on w.id = r.waitlist_entry_id
      left join patients p on p.id = w.patient_id
      where o.clinic_id = ${clinic.id}
      group by o.id, d.name
      order by o.created_at desc limit 20`,
  }));
  const OFFER = { open: "Waiting for a YES", claimed: "Filled", expired: "Closed" } as Record<string, string>;

  return (
    <div className="space-y-8">
      <AutoRefresh />
      <section className="space-y-2">
        <h1 className="text-2xl font-semibold">Waitlist</h1>
        <p className="text-sm text-muted-foreground">
          When an appointment is cancelled, the time is offered to these patients automatically. The first to say yes gets it.
        </p>
        {entries.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-muted-foreground">Nobody is waiting.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead><TableHead>Doctor</TableHead><TableHead>Day</TableHead><TableHead>Waiting since</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{e.patient}<span className="block text-xs text-muted-foreground">{e.phone}</span></TableCell>
                  <TableCell>{e.doctor ?? (e.specialty ? `Any ${e.specialty}` : "Any doctor")}</TableCell>
                  <TableCell>{e.day ? formatDay(e.day, clinic.timezone, now) : "Any day"}</TableCell>
                  <TableCell>{formatSlot(e.created_at, clinic.timezone)}</TableCell>
                  <TableCell><RemoveButton slug={slug} id={e.id} name={e.patient} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-medium">Recent offers</h2>
        {offers.length === 0 && <p className="text-sm text-muted-foreground">No freed times have been offered yet.</p>}
        <ul className="space-y-2">
          {offers.map((o) => (
            <li key={o.id} className="rounded-xl border p-3 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {formatSlot(o.starts_at, clinic.timezone)} with {o.doctor}
                <Badge variant={o.status === "claimed" ? "default" : "secondary"}>{OFFER[o.status]}</Badge>
              </p>
              <p className="text-muted-foreground">
                {(o.recipients as { name: string; sent: boolean; response: string | null }[])
                  .map((r) => `${r.name} (${r.response === "yes" ? "booked it" : r.response === "late" ? "replied too late" : r.sent ? "sent, no reply" : "not sent"})`)
                  .join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
