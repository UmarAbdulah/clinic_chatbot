import { requirePlatformAdmin } from "@/lib/auth";
import { NewClinicForm } from "../../forms";

export default async function NewClinicPage() {
  await requirePlatformAdmin();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New clinic</h1>
      <p className="text-sm text-muted-foreground">It starts in demo mode, so you can show the full flow before any Meta approval.</p>
      <NewClinicForm />
    </div>
  );
}
