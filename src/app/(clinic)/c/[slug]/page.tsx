import Link from "next/link";
import { requireClinicMember } from "@/lib/auth";
import { needsReplyCount } from "@/lib/dashboard/conversations";
import { AutoRefresh } from "@/components/auto-refresh";
import { asUser } from "@/lib/db";
import { daySchedule, todayStats } from "@/lib/dashboard/schedule";
import { listActiveDoctors } from "@/lib/repo/doctors";
import { formatSlotParts, localDate } from "@/lib/time";
import { AppointmentActions } from "@/components/schedule/appointment-actions";
import { BookingDialog } from "@/components/schedule/booking-dialog";
import { StatusBadge } from "@/components/schedule/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function TodayPage({ params }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  const now = new Date();
  const today = localDate(now, clinic.timezone);
  const { stats, rows, doctors, waiting } = await asUser(user.id, async (tx) => ({
    stats: await todayStats(tx, clinic, now),
    rows: await daySchedule(tx, clinic, today),
    waiting: await needsReplyCount(tx, clinic.id),
    doctors: (await listActiveDoctors(tx, clinic.id)).map((d) => ({ id: d.id, name: d.name })),
  }));

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      {waiting > 0 && (
        <Link href={`/c/${slug}/conversations?filter=needs-reply`} className="block rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          {waiting === 1 ? "1 patient is waiting for a reply from reception →" : `${waiting} patients are waiting for a reply from reception →`}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Today</h1>
          <p className="text-sm text-muted-foreground">{formatSlotParts(now, clinic.timezone).day}</p>
        </div>
        {doctors.length > 0 && (
          <BookingDialog slug={slug} doctors={doctors} initial={{ doctorId: doctors[0].id, date: today, at: "" }} trigger={<Button>New booking</Button>} />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Patients today", stats.patients],
          ["Confirmed", `${stats.confirmedPct}%`],
          ["Open slots left today", stats.openSlots],
          ["On the waitlist", stats.waitlist],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent>
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border p-6 text-center text-muted-foreground">No appointments today.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Doctor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium whitespace-nowrap">{formatSlotParts(r.starts_at, clinic.timezone).time}</TableCell>
                <TableCell>
                  {r.patient}
                  <span className="block text-xs text-muted-foreground">{r.phone}</span>
                </TableCell>
                <TableCell>{r.doctor}</TableCell>
                <TableCell><StatusBadge status={r.status} /></TableCell>
                <TableCell>
                  <AppointmentActions slug={slug} date={today} doctors={doctors} appointment={{ id: r.id, status: r.status, doctorId: r.doctor_id, patient: r.patient }} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
