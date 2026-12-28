import { z } from "zod";
import { findMembership, getUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { audit, exportPatientData } from "@/lib/privacy";

/** Subject access request: everything held about one patient, as a file. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const user = await getUser();
  if (!user) return new Response("Please log in again", { status: 401 });
  const m = await findMembership(user, slug);
  if (!m) return new Response("Not found", { status: 404 });
  if (m.role !== "owner") return new Response("Only the clinic owner can export patient data", { status: 403 });
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });

  const data = await asUser(user.id, async (tx) => {
    const [own] = await tx`select 1 from patients where id = ${id} and clinic_id = ${m.clinic.id} and not deleted`;
    if (!own) return null;
    await audit(tx, { clinicId: m.clinic.id, userId: user.id, action: "export_patient", target: id });
    return exportPatientData(tx, id);
  });
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="patient-${id}.json"`,
      "cache-control": "no-store",
    },
  });
}
