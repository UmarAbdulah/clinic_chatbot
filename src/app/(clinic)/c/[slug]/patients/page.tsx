import Link from "next/link";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { searchPatients } from "@/lib/dashboard/patients";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default async function PatientsPage({ params, searchParams }: PageProps<"/c/[slug]/patients">) {
  const { slug } = await params;
  const { q } = await searchParams;
  const term = typeof q === "string" ? q.slice(0, 100) : "";
  const { user, clinic } = await requireClinicMember(slug);
  const groups = await asUser(user.id, (tx) => searchPatients(tx, clinic.id, term));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Patients</h1>
      <form className="flex max-w-md gap-2">
        <Input key={term} name="q" defaultValue={term} placeholder="Search by name or phone number" aria-label="Search patients" />
        <Button type="submit">Search</Button>
      </form>
      {groups.length === 0 && <p className="text-muted-foreground">{term ? "No patients match that." : "No patients yet."}</p>}
      <ul className="space-y-2">
        {groups.map((g) => (
          <li key={g.contact_id} className="rounded-xl border p-3">
            <p className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">
              {g.phone}
              {g.opted_out ? <Badge variant="destructive">Opted out</Badge> : !g.consent && <Badge variant="secondary">No WhatsApp consent</Badge>}
            </p>
            <ul className="flex flex-wrap gap-2">
              {g.patients.map((p) => (
                <li key={p.id}>
                  <Button asChild variant="outline" size="sm">
                    <Link prefetch={false} href={`/c/${slug}/patients/${p.id}`}>
                      {p.name}
                      {p.relation !== "self" && <span className="text-muted-foreground"> · {p.relation}</span>}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
