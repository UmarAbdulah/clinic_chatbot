"use client";

import { useState } from "react";
import { DropdownMenu } from "radix-ui";
import { CalendarClock, Check, Ellipsis, UserX, X } from "lucide-react";
import { markStatus, staffCancel, staffReschedule } from "@/app/(clinic)/c/[slug]/actions";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TimePicker, type DoctorOption } from "./time-picker";

const ITEM = "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-highlighted:bg-muted";

export function AppointmentActions({
  slug, appointment, doctors, date,
}: {
  slug: string;
  appointment: { id: string; status: string; doctorId: string; patient: string };
  doctors: DoctorOption[];
  date: string;
}) {
  const { busy, run } = useRun();
  const [dialog, setDialog] = useState<"move" | "cancel" | null>(null);
  const [choice, setChoice] = useState({ doctorId: appointment.doctorId, date, at: "" });
  const active = appointment.status === "booked" || appointment.status === "confirmed";
  const close = () => setDialog(null);

  return (
    <div className="flex items-center gap-1">
      {appointment.status !== "completed" && (
        <Button size="sm" variant="outline" className="h-8 cursor-pointer max-md:h-10" disabled={busy} onClick={() => run(() => markStatus(slug, appointment.id, "completed"), "Marked as arrived")}>
          <Check aria-hidden /> Arrived
        </Button>
      )}
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <Button size="icon-sm" variant="ghost" className="size-8 cursor-pointer max-md:size-10" disabled={busy} aria-label={`More actions for ${appointment.patient}`}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={4} className="z-50 min-w-52 rounded-xl border bg-popover p-1.5 shadow-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0">
            {appointment.status !== "no_show" && (
              <DropdownMenu.Item className={ITEM} onSelect={() => run(() => markStatus(slug, appointment.id, "no_show"), "Marked as no-show")}>
                <UserX aria-hidden className="size-4" /> No-show
              </DropdownMenu.Item>
            )}
            {active && (
              <>
                <DropdownMenu.Item className={ITEM} onSelect={() => setDialog("move")}>
                  <CalendarClock aria-hidden className="size-4" /> Reschedule
                </DropdownMenu.Item>
                <DropdownMenu.Item className={`${ITEM} text-destructive`} onSelect={() => setDialog("cancel")}>
                  <X aria-hidden className="size-4" /> Cancel appointment
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <Dialog open={dialog === "move"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-5 sm:max-w-md [&_input]:h-10 [&_select]:h-10">
          <DialogHeader>
            <DialogTitle>Move {appointment.patient}’s appointment</DialogTitle>
            <DialogDescription>The old time is freed once the new one is booked.</DialogDescription>
          </DialogHeader>
          <TimePicker slug={slug} doctors={doctors} value={choice} onChange={setChoice} />
          <Button className="h-10 cursor-pointer" disabled={busy || !choice.at} onClick={() => run(() => staffReschedule(slug, appointment.id, choice.doctorId, choice.at), "Appointment moved", close)}>
            Move appointment
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "cancel"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="p-5 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel {appointment.patient}’s appointment?</DialogTitle>
            <DialogDescription>
              The time will be offered to the waitlist. We don’t message {appointment.patient} about this, so please tell them yourself.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-10 cursor-pointer" onClick={close}>Keep appointment</Button>
            <Button variant="destructive" className="h-10 cursor-pointer" disabled={busy} onClick={() => run(() => staffCancel(slug, appointment.id), "Appointment cancelled", close)}>
              Cancel appointment
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
