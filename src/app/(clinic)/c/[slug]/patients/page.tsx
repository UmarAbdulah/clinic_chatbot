import { formatInTimeZone } from "date-fns-tz";
import { Directory } from "@/components/patients/directory";
import { requireClinicMember } from "@/lib/auth";
import { story } from "@/lib/dashboard/patient-view";
import { searchPatients } from "@/lib/dashboard/patients";
import { asUser } from "@/lib/db";

const LABEL: Record<string, string> = { booked: "Pending", confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled", no_show: "No-show" };

export default async function PatientsPage({ params, searchParams }: PageProps<"/c/[slug]/patients">) {
  const { slug } = await params;
  const { q } = await searchParams;
  const term = typeof q === "string" ? q.slice(0, 100) : "";
  const { user, clinic } = await requireClinicMember(slug);
  const groups = await asUser(user.id, (tx) => searchPatients(tx, clinic.id, term));
  const now = new Date();
  const day = (at: string) => formatInTimeZone(new Date(at), clinic.timezone, "EEE d MMM");
  const typed = term.trim().toLowerCase();

  const households = groups.map((g) => ({
    contactId: g.contact_id, phone: g.phone, consent: g.consent, optedOut: g.opted_out,
    people: g.patients
      .map((p) => {
        const visits = p.visits.map((v) => ({ ...v, at: new Date(v.at).toISOString() }));
        const { next, lastSeen } = story(visits, now);
        return {
          id: p.id, name: p.name, relation: p.relation,
          next: next ? { date: formatInTimeZone(new Date(next.at), clinic.timezone, "d"), month: formatInTimeZone(new Date(next.at), clinic.timezone, "MMM"),
            when: `${formatInTimeZone(new Date(next.at), clinic.timezone, "EEE h:mm aaa")}`, doctor: next.doctor } : null,
          note: lastSeen ? `Last seen ${day(lastSeen.at)}` : next ? "First visit coming up" : visits.length ? "Nothing coming up" : "No visits yet",
          dots: visits.slice(-5).map((v) => ({ status: v.status, label: `${day(v.at)}: ${LABEL[v.status]}` })),
        };
      })
      // Whoever was searched for sits at the top of their household.
      .sort((a, b) => Number(!!typed && b.name.toLowerCase().includes(typed)) - Number(!!typed && a.name.toLowerCase().includes(typed))),
  }));

  return <Directory slug={slug} term={term} households={households} />;
}
