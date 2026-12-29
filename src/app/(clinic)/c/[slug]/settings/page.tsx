import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { listMembers } from "@/lib/members";
import { formatSlot } from "@/lib/time";
import { SettingsBoard } from "@/components/settings/board";

export default async function SettingsPage({ params }: PageProps<"/c/[slug]/settings">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  const { doctors, timeOff } = await asUser(user.id, async (tx) => ({
    doctors: await tx`select id, name, specialty, slot_minutes, active from doctors where clinic_id = ${clinic.id} order by created_at, name`,
    timeOff: await tx`select id, doctor_id, starts_at, ends_at, reason from doctor_time_off
      where clinic_id = ${clinic.id} and ends_at > now() order by starts_at`,
  }));
  const members = await listMembers(clinic.id);
  const info = clinic.info ?? {};

  return (
    <SettingsBoard
      slug={slug}
      facts={{ country: clinic.country === "ZA" ? "South Africa" : "United Kingdom", timezone: clinic.timezone, live: clinic.channel_mode === "whatsapp" }}
      profile={{ name: clinic.name, address: clinic.address ?? "", phone: clinic.phone ?? "" }}
      rules={{
        reminderHours: clinic.reminder_offsets_minutes.map((m) => Math.round((m / 60) * 100) / 100),
        cutoffMinutes: clinic.waitlist_offer_cutoff_minutes,
        maxRecipients: clinic.waitlist_max_recipients,
        horizonDays: clinic.booking_horizon_days,
        retentionDays: clinic.message_retention_days,
        openingHours: info.opening_hours ?? "", parking: info.parking ?? "", fees: info.fees ?? "", website: info.website ?? "",
      }}
      doctors={doctors.map((d) => ({
        id: d.id,
        name: d.name,
        specialty: d.specialty ?? "",
        slotMinutes: d.slot_minutes,
        active: d.active,
        timeOff: timeOff.filter((t) => t.doctor_id === d.id).map((t) => ({
          id: t.id, from: formatSlot(t.starts_at, clinic.timezone), to: formatSlot(t.ends_at, clinic.timezone), reason: t.reason ?? "",
        })),
      }))}
      members={members.map((m) => ({ id: m.user_id, email: m.email, you: m.user_id === user.id }))}
    />
  );
}
