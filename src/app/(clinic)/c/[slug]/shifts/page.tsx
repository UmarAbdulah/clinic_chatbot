import { formatInTimeZone } from "date-fns-tz";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { localDate, weekdayOf } from "@/lib/time";
import type { DayShift } from "@/lib/dashboard/shifts-view";
import { ShiftsBoard } from "@/components/shifts/board";

export default async function ShiftsPage({ params }: PageProps<"/c/[slug]/shifts">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  const { doctors, hours } = await asUser(user.id, async (tx) => ({
    doctors: await tx`select id, name, specialty, active from doctors where clinic_id = ${clinic.id} order by created_at, name`,
    hours: await tx`select doctor_id, weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end"
      from doctor_hours where clinic_id = ${clinic.id} order by weekday, start_time`,
  }));

  const now = new Date();
  const [h, m] = formatInTimeZone(now, clinic.timezone, "H:m").split(":").map(Number);

  return (
    <>
      <AutoRefresh seconds={60} />
      <ShiftsBoard
        slug={slug}
        today={weekdayOf(localDate(now, clinic.timezone))}
        minute={h * 60 + m}
        doctors={doctors.map((d) => ({
          id: d.id,
          name: d.name,
          specialty: d.specialty ?? "",
          active: d.active,
          week: hours.filter((h) => h.doctor_id === d.id).map((h) => ({ weekday: h.weekday, start: h.start, end: h.end }) as DayShift),
        }))}
      />
    </>
  );
}
