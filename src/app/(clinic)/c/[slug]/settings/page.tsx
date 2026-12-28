import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { listMembers } from "@/lib/members";
import { formatSlot } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BotForm, DoctorForm, HoursForm, InviteForm, ProfileForm, RemoveButton, TimeOffForm } from "./forms";

export default async function SettingsPage({ params }: PageProps<"/c/[slug]/settings">) {
  const { slug } = await params;
  const { user, clinic, role } = await requireClinicMember(slug);
  if (role !== "owner") {
    return <p className="text-muted-foreground">Only the clinic owner can see and change settings.</p>;
  }
  const { doctors, hours, timeOff } = await asUser(user.id, async (tx) => ({
    doctors: await tx`select id, name, specialty, slot_minutes, active from doctors where clinic_id = ${clinic.id} order by created_at, name`,
    hours: await tx`select doctor_id, weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end"
      from doctor_hours where clinic_id = ${clinic.id} order by weekday, start_time`,
    timeOff: await tx`select id, doctor_id, starts_at, ends_at, reason from doctor_time_off
      where clinic_id = ${clinic.id} and ends_at > now() order by starts_at`,
  }));
  const members = await listMembers(clinic.id);
  const info = clinic.info ?? {};

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <Card>
        <CardHeader><CardTitle>Clinic details</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {clinic.country === "ZA" ? "South Africa" : "United Kingdom"} · times shown in {clinic.timezone} · WhatsApp:{" "}
            {clinic.channel_mode === "whatsapp" ? "live" : "demo mode"} (FloeAI manages the connection)
          </p>
          <ProfileForm slug={slug} clinic={{ name: clinic.name, address: clinic.address ?? "", phone: clinic.phone ?? "" }} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Booking assistant</CardTitle></CardHeader>
        <CardContent>
          <BotForm
            slug={slug}
            value={{
              reminderHours: clinic.reminder_offsets_minutes.map((m) => Math.round((m / 60) * 100) / 100),
              cutoffMinutes: clinic.waitlist_offer_cutoff_minutes,
              maxRecipients: clinic.waitlist_max_recipients,
              horizonDays: clinic.booking_horizon_days,
              retentionDays: clinic.message_retention_days,
              openingHours: info.opening_hours ?? "", parking: info.parking ?? "", fees: info.fees ?? "", website: info.website ?? "",
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Doctors</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {doctors.map((d) => (
            <details key={d.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer font-medium">
                {d.name} <span className="text-sm font-normal text-muted-foreground">{d.specialty}</span>{" "}
                {!d.active && <Badge variant="secondary">Not taking bookings</Badge>}
              </summary>
              <div className="mt-3 space-y-5">
                <DoctorForm slug={slug} doctor={{ id: d.id, name: d.name, specialty: d.specialty ?? "", slotMinutes: d.slot_minutes, active: d.active }} />
                <HoursForm slug={slug} doctorId={d.id} hours={hours.filter((h) => h.doctor_id === d.id) as unknown as { weekday: number; start: string; end: string }[]} />
                <div className="space-y-2">
                  <h3 className="font-medium">Time off</h3>
                  <ul className="space-y-1 text-sm">
                    {timeOff.filter((t) => t.doctor_id === d.id).map((t) => (
                      <li key={t.id} className="flex items-center gap-2">
                        {formatSlot(t.starts_at, clinic.timezone)} to {formatSlot(t.ends_at, clinic.timezone)}
                        {t.reason && <span className="text-muted-foreground">({t.reason})</span>}
                        <RemoveButton slug={slug} kind="timeOff" id={t.id} confirm="Remove this time off?" />
                      </li>
                    ))}
                  </ul>
                  <TimeOffForm slug={slug} doctorId={d.id} />
                </div>
              </div>
            </details>
          ))}
          <div>
            <h3 className="mb-2 font-medium">Add a doctor</h3>
            <DoctorForm slug={slug} />
            <p className="mt-1 text-xs text-muted-foreground">Then open the doctor above to set their working hours.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Staff logins</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-1 text-sm">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-2">
                {m.email} <Badge variant="secondary">{m.role === "owner" ? "Owner" : "Staff"}</Badge>
                {m.user_id !== user.id && <RemoveButton slug={slug} kind="staff" id={m.user_id} confirm={`Remove ${m.email}’s access?`} />}
              </li>
            ))}
          </ul>
          <InviteForm slug={slug} />
        </CardContent>
      </Card>
    </div>
  );
}
