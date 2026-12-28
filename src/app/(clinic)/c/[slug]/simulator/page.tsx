import { requireClinicMember } from "@/lib/auth";
import { Simulator } from "./simulator";

export default async function SimulatorPage({ params }: PageProps<"/c/[slug]/simulator">) {
  const { slug } = await params;
  const { clinic } = await requireClinicMember(slug);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Simulator</h1>
        <p className="text-sm text-muted-foreground">
          Chat with your booking assistant exactly as a patient would. Nothing is sent over WhatsApp and nothing costs money.
        </p>
      </div>
      {clinic.channel_mode === "whatsapp" && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This clinic is live. Bookings made here are real entries in your calendar, and cancelling one can offer the time to real
          patients on the waitlist.
        </p>
      )}
      <Simulator slug={slug} defaultPhone={clinic.country === "ZA" ? "+27821230000" : "+447700900123"} />
    </div>
  );
}
