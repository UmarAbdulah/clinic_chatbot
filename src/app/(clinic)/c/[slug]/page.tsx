import { formatInTimeZone } from "date-fns-tz";
import { AutoRefresh } from "@/components/auto-refresh";
import { TodayBoard } from "@/components/today/board";
import { requireClinicMember } from "@/lib/auth";
import { todayStats } from "@/lib/dashboard/schedule";
import { appointmentsOn, automationActivity, availability, failedReminders, freeTimes, hoursFrom, minuteOfDay, waitingConversations } from "@/lib/dashboard/today";
import { firstName, followUps, greeting } from "@/lib/dashboard/today-view";
import { asUser } from "@/lib/db";
import { clinicAvailability, listActiveDoctors } from "@/lib/repo/doctors";
import { addDaysToDate, formatDay, localDate } from "@/lib/time";

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export default async function TodayPage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const q = await searchParams;
  const { user, clinic } = await requireClinicMember(slug);
  const now = new Date();
  const today = localDate(now, clinic.timezone);
  const date = isDate(q.date) ? q.date : today;

  const data = await asUser(user.id, async (tx) => {
    const active = await listActiveDoctors(tx, clinic.id);
    const all = await clinicAvailability(tx, clinic.id, now);
    const tomorrowDate = addDaysToDate(today, 1);
    const byDay = await appointmentsOn(tx, clinic, [...new Set([today, date, tomorrowDate])]);
    return {
      doctors: active.map((d) => ({ id: d.id, name: d.name, slotMinutes: d.slot_minutes })),
      hours: hoursFrom(all, date),
      stats: await todayStats(tx, clinic, now, all),
      todays: byDay.get(today)!,
      appointments: byDay.get(date)!,
      free: freeTimes(all, clinic, active, date, now),
      tomorrow: byDay.get(tomorrowDate)!,
      failed: await failedReminders(tx, clinic, now),
      waiting: await waitingConversations(tx, clinic, now),
      availability: await availability(tx, clinic, now, all),
      activity: await automationActivity(tx, clinic, now),
    };
  });

  const { stats } = data;
  const booked = data.todays.filter((a) => a.status !== "cancelled");
  const confirmed = booked.filter((a) => a.status === "confirmed" || a.status === "completed").length;
  const pending = booked.filter((a) => a.status === "booked").length;
  const cancelled = data.todays.length - booked.length;
  const name = firstName(user.email);
  const minute = minuteOfDay(now, clinic.timezone);
  const chase = followUps(data.todays, minute);
  const tomorrow = data.tomorrow.filter((a) => a.status !== "cancelled");

  return (
    <>
      <AutoRefresh seconds={30} />
      <TodayBoard
        slug={slug}
        date={date}
        today={today}
        isToday={date === today}
        isPast={date < today}
        now={minute}
        dayLabel={formatDay(date, clinic.timezone, now)}
        prev={addDaysToDate(date, -1)}
        next={addDaysToDate(date, 1)}
        hello={`${greeting(Number(formatInTimeZone(now, clinic.timezone, "H")))}${name ? `, ${name}` : ""}`}
        dateLine={formatInTimeZone(now, clinic.timezone, "EEEE, d MMMM")}
        clinicName={clinic.name}
        figures={[
          { label: "Today’s appointments", value: booked.length, note: `${stats.patients} patients` },
          { label: "Confirmed", value: confirmed, note: `${pending} still pending` },
          { label: "Cancelled", value: cancelled, note: "today" },
          { label: "Available slots", value: stats.openSlots, note: "left today" },
          { label: "On the waitlist", value: stats.waitlist, note: "want an earlier time" },
        ]}
        doctors={data.doctors}
        availability={data.availability}
        hours={data.hours}
        appointments={data.appointments}
        free={data.free}
        waiting={data.waiting}
        activity={data.activity}
        failed={data.failed}
        unmarked={chase.unmarked}
        unconfirmed={chase.unconfirmed}
        nextUp={chase.next}
        tomorrow={{ date: addDaysToDate(today, 1), booked: tomorrow.length, unconfirmed: tomorrow.filter((a) => a.status === "booked").length }}
      />
    </>
  );
}
