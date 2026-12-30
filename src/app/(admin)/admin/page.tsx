import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { clinicOverview } from "@/lib/dashboard/admin";
import { Fleet } from "@/components/admin/fleet";

export default async function AdminPage() {
  const admin = await requirePlatformAdmin();
  const clinics = await asUser(admin.id, (tx) => clinicOverview(tx, new Date()));
  return <Fleet clinics={clinics.map(({ channelMode, ...c }) => ({ ...c, live: channelMode === "whatsapp" }))} />;
}
