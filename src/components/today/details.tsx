"use client";

import Link from "next/link";
import { AppointmentActions } from "@/components/schedule/appointment-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Appointment } from "@/lib/dashboard/today";
import { SOURCE, StatusChip } from "./shared";

const REMINDER: Record<string, string> = { pending: "Scheduled", sent: "Sent", skipped: "Not sent", failed: "Failed to send" };

type Props = {
  slug: string; date: string; when: string; doctors: { id: string; name: string; slotMinutes: number }[];
  appointment: Appointment | undefined; onClose: () => void;
};

/** One appointment's details and what can be done with it, shared by Today and Calendar. */
export function AppointmentDetails({ slug, date, when, doctors, appointment: a, onClose }: Props) {
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()}>
      {a && (
        <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg">{a.patient}</DialogTitle>
            <DialogDescription>{when} at {a.time}</DialogDescription>
          </DialogHeader>
          <dl className="divide-y text-sm">
            {[
              ["Status", <StatusChip key="s" status={a.status} />],
              ["Doctor", `${a.doctor}${a.specialty ? ` · ${a.specialty}` : ""}`],
              ["Booked through", SOURCE[a.source].label],
              ["Phone", a.phone || "Removed"],
              ["Reminder", a.reminder ? REMINDER[a.reminder] : "None scheduled"],
            ].map(([label, value]) => (
              <div key={label as string} className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="outline" className="h-9">
              <Link prefetch={false} href={`/c/${slug}/patients/${a.patientId}`}>View patient record</Link>
            </Button>
            {a.status !== "cancelled" && <AppointmentActions slug={slug} date={date} doctors={doctors} appointment={{ id: a.id, status: a.status, doctorId: a.doctorId, patient: a.patient }} />}
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
