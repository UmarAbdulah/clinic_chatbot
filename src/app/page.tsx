import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isPlatformAdmin, requireUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { ShellSkeleton } from "@/components/skeletons";

export default function Home() {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Route />
    </Suspense>
  );
}

/** Sends each person to the right place after signing in. */
async function Route() {
  const user = await requireUser();
  if (await isPlatformAdmin(user.id)) redirect("/admin");
  const [clinic] = await asUser(user.id, (tx) => tx`select c.slug from clinic_members m join clinics c on c.id = m.clinic_id
    where m.user_id = ${user.id} order by c.name limit 1`);
  if (clinic) redirect(`/c/${clinic.slug}`);
  return <p className="p-8">Your account isn’t linked to a clinic yet. Please contact FloeAI.</p>;
}
