import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { formatDay, formatSlot } from "@/lib/time";
import { lane, ordinal, preference, waited } from "@/lib/dashboard/waitlist-view";
import { AutoRefresh } from "@/components/auto-refresh";
import { WaitlistBoard, type Offer } from "@/components/waitlist/board";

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
          'key', r.id, 'entry', r.waitlist_entry_id, 'name', p.name, 'sent', r.sent_at is not null, 'response', r.response) order by w.created_at)
          filter (where r.id is not null), '[]') as recipients
      from slot_offers o join doctors d on d.id = o.doctor_id
      left join slot_offer_recipients r on r.offer_id = o.id
      left join waitlist_entries w on w.id = r.waitlist_entry_id
      left join patients p on p.id = w.patient_id
      where o.clinic_id = ${clinic.id}
      group by o.id, d.name
      order by o.created_at desc limit 20`,
  }));

  return (
    <>
      <AutoRefresh />
      <WaitlistBoard
        slug={slug}
        line={entries.map((e, i) => ({
          id: e.id,
          place: ordinal(i + 1),
          name: e.patient,
          phone: e.phone,
          wants: preference(e.doctor, e.specialty),
          day: e.day ? formatDay(e.day, clinic.timezone, now) : "Any day",
          waited: waited(e.created_at, clinic.timezone, now),
        }))}
        offers={offers.map((o) => ({
          id: o.id,
          status: o.status as Offer["status"],
          when: formatSlot(o.starts_at, clinic.timezone),
          doctor: o.doctor,
          runners: (o.recipients as { key: string; entry: string; name: string; sent: boolean; response: string | null }[])
            .map((r) => ({ key: r.key, entry: r.entry, name: r.name, ...lane(o.status, r) })),
        }))}
      />
    </>
  );
}
