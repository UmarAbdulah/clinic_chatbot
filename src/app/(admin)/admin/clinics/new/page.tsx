import { requirePlatformAdmin } from "@/lib/auth";
import { NewClinicForm } from "../../forms";

export default async function NewClinicPage() {
  await requirePlatformAdmin();
  return <NewClinicForm />;
}
