"use client";

import { useState } from "react";
import { markStatus, staffCancel, staffReschedule } from "@/app/(clinic)/c/[slug]/actions";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TimePicker, type DoctorOption } from "./time-picker";

export function AppointmentActions({
  slug, appointment, doctors, date,
}: {
  slug: string;
  appointment: { id: string; status: string; doctorId: string; patient: string };
  doctors: DoctorOption[];
  date: string;
}) {
  const { busy, run } = useRun();
  const [moving, setMoving] = useState(false);
  const [choice, setChoice] = useState({ doctorId: appointment.doctorId, date, at: "" });
  const active = appointment.status === "booked" || appointment.status === "confirmed";

  return (
    <div className="flex flex-wrap gap-1">
      {appointment.status !== "completed" && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => markStatus(slug, appointment.id, "completed"), "Marked as arrived")}>
          Arrived
        </Button>
      )}
      {appointment.status !== "no_show" && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => markStatus(slug, appointment.id, "no_show"), "Marked as no-show")}>
          No-show
        </Button>
      )}
      {active && (
        <>
          <Dialog open={moving} onOpenChange={setMoving}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline">Reschedule</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Move {appointment.patient}’s appointment</DialogTitle>
                <DialogDescription>The old time is freed once the new one is booked.</DialogDescription>
              </DialogHeader>
              <TimePicker slug={slug} doctors={doctors} value={choice} onChange={setChoice} />
              <Button
                disabled={busy || !choice.at}
                onClick={() => run(() => staffReschedule(slug, appointment.id, choice.doctorId, choice.at), "Appointment moved", () => setMoving(false))}
              >
                Move appointment
              </Button>
            </DialogContent>
          </Dialog>
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Cancel ${appointment.patient}’s appointment? The time will be offered to the waitlist.`)) {
                run(() => staffCancel(slug, appointment.id), "Appointment cancelled");
              }
            }}
          >
            Cancel
          </Button>
        </>
      )}
    </div>
  );
}
