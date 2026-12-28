import Link from "next/link";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { freeSlotsFor } from "@/lib/booking";
import { daySchedule, type ScheduleRow } from "@/lib/dashboard/schedule";
import { listActiveDoctors } from "@/lib/repo/doctors";
import { addDaysToDate, formatDay, formatSlotParts, localDate, weekdayOf } from "@/lib/time";
import { AppointmentActions } from "@/components/schedule/appointment-actions";
import { BookingDialog } from "@/components/schedule/booking-dialog";
import { StatusBadge } from "@/components/schedule/status-badge";
import { Button } from "@/components/ui/button";

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export default async function CalendarPage({ params, searchParams }: PageProps<"/c/[slug]/calendar">) {
  const { slug } = await params;
  const q = await searchParams;
  const { user, clinic } = await requireClinicMember(slug);
  const now = new Date();
  const today = localDate(now, clinic.timezone);
  const date = isDate(q.date) ? q.date : today;
  const view = q.view === "week" ? "week" : "day";
  const monday = addDaysToDate(date, -((weekdayOf(date) + 6) % 7));
  const days = view === "week" ? Array.from({ length: 7 }, (_, i) => addDaysToDate(monday, i)) : [date];

  const data = await asUser(user.id, async (tx) => {
    const all = (await listActiveDoctors(tx, clinic.id)).map((d) => ({ id: d.id, name: d.name }));
    const selected = all.filter((d) => d.id === q.doctor);
    const shown = selected.length ? selected : all;
    const perDay = [];
    for (const day of days) {
      const rows = (await daySchedule(tx, clinic, day)).filter((r) => shown.some((d) => d.id === r.doctor_id));
      const columns = [];
      for (const d of shown) {
        columns.push({ doctor: d, free: await freeSlotsFor(tx, clinic, { id: d.id }, day, now), booked: rows.filter((r) => r.doctor_id === d.id) });
      }
      perDay.push({ day, rows, columns });
    }
    return { all, filter: selected[0]?.id, perDay };
  });

  const href = (over: { date?: string; view?: string; doctor?: string | null }) => {
    const doctor = over.doctor === undefined ? data.filter : over.doctor;
    return {
      pathname: `/c/${slug}/calendar`,
      query: { date: over.date ?? date, view: over.view ?? view, ...(doctor ? { doctor } : {}) },
    };
  };
  const step = view === "week" ? 7 : 1;
  const time = (at: Date) => formatSlotParts(at, clinic.timezone).time;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Calendar</h1>
          <p className="text-sm text-muted-foreground">
            {view === "week" ? `Week of ${formatDay(monday, clinic.timezone, now)}` : formatDay(date, clinic.timezone, now)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button asChild variant="outline" size="sm"><Link href={href({ date: addDaysToDate(date, -step) })}>← Earlier</Link></Button>
          <Button asChild variant="outline" size="sm"><Link href={href({ date: today })}>Today</Link></Button>
          <Button asChild variant="outline" size="sm"><Link href={href({ date: addDaysToDate(date, step) })}>Later →</Link></Button>
          <Button asChild variant={view === "day" ? "default" : "outline"} size="sm"><Link href={href({ view: "day" })}>Day</Link></Button>
          <Button asChild variant={view === "week" ? "default" : "outline"} size="sm"><Link href={href({ view: "week" })}>Week</Link></Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        <Button asChild size="sm" variant={data.filter ? "outline" : "secondary"}><Link href={href({ doctor: null })}>All doctors</Link></Button>
        {data.all.map((d) => (
          <Button asChild key={d.id} size="sm" variant={data.filter === d.id ? "secondary" : "outline"}>
            <Link href={href({ doctor: d.id })}>{d.name}</Link>
          </Button>
        ))}
      </div>

      {view === "day" ? (
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {data.perDay[0].columns.map((col) => (
            <section key={col.doctor.id} className="rounded-xl border p-3">
              <h2 className="mb-2 font-medium">{col.doctor.name}</h2>
              <ul className="space-y-2">
                {col.booked.map((r) => <Booked key={r.id} r={r} slug={slug} doctors={data.all} date={date} time={time(r.starts_at)} />)}
              </ul>
              {col.booked.length === 0 && <p className="text-sm text-muted-foreground">No bookings.</p>}
              <h3 className="mt-3 mb-1 text-xs font-medium text-muted-foreground uppercase">Free — tap to book</h3>
              <div className="flex flex-wrap gap-1">
                {col.free.map((s) => (
                  <BookingDialog
                    key={s.at.toISOString()}
                    slug={slug}
                    doctors={data.all}
                    initial={{ doctorId: col.doctor.id, date, at: s.at.toISOString() }}
                    trigger={<Button size="xs" variant="outline">{time(s.at)}</Button>}
                  />
                ))}
                {col.free.length === 0 && <p className="text-sm text-muted-foreground">No free times.</p>}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-4 2xl:grid-cols-7">
          {data.perDay.map((d) => {
            const free = d.columns.reduce((n, c) => n + c.free.length, 0);
            return (
              <section key={d.day} className="rounded-xl border p-3">
                <h2 className="font-medium"><Link className="underline-offset-4 hover:underline" href={href({ date: d.day, view: "day" })}>{formatDay(d.day, clinic.timezone, now)}</Link></h2>
                <p className="mb-2 text-xs text-muted-foreground">{free} free</p>
                <ul className="space-y-1 text-sm">
                  {d.rows.map((r: ScheduleRow) => (
                    <li key={r.id} className="rounded-md bg-muted px-2 py-1">
                      <span className="font-medium">{time(r.starts_at)}</span> {r.patient}
                      <span className="block text-xs text-muted-foreground">{r.doctor}</span>
                    </li>
                  ))}
                </ul>
                <Button asChild size="xs" variant="outline" className="mt-2"><Link href={href({ date: d.day, view: "day" })}>Open day</Link></Button>
              </section>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Appointments can be booked up to {clinic.booking_horizon_days} days ahead.</p>
    </div>
  );
}

function Booked({ r, slug, doctors, date, time }: { r: ScheduleRow; slug: string; doctors: { id: string; name: string }[]; date: string; time: string }) {
  return (
    <li className="rounded-lg border bg-muted/40 p-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
        <span><span className="font-medium">{time}</span> {r.patient}</span>
        <StatusBadge status={r.status} />
      </div>
      <AppointmentActions slug={slug} date={date} doctors={doctors} appointment={{ id: r.id, status: r.status, doctorId: r.doctor_id, patient: r.patient }} />
    </li>
  );
}
