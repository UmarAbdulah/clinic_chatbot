"use client";

import { useState, type ReactNode } from "react";
import { staffBook } from "@/app/(clinic)/c/[slug]/actions";
import { NativeSelect } from "@/components/native-select";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimePicker, type Choice, type DoctorOption } from "./time-picker";

/** Staff booking form. `trigger` is the button that opens it; `initial` preselects a doctor, day and time. */
export function BookingDialog({
  slug, doctors, initial, trigger,
}: {
  slug: string;
  doctors: DoctorOption[];
  initial: Choice;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(initial);
  const [agreed, setAgreed] = useState(false);
  const { busy, run } = useRun();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setChoice(initial);
          setAgreed(false);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto p-5 sm:max-w-md [&_input:not([type=checkbox])]:h-10 [&_select]:h-10">
        <DialogHeader>
          <DialogTitle>Book an appointment</DialogTitle>
          <DialogDescription>For a patient on the phone or at the desk.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              () => staffBook(slug, {
                phone: String(f.get("phone")),
                patientName: String(f.get("patientName")),
                relation: String(f.get("relation")) as "self",
                doctorId: choice.doctorId,
                startsAt: choice.at,
                sendWhatsapp: agreed,
              }),
              "Appointment booked",
              () => setOpen(false),
            );
          }}
        >
          <TimePicker slug={slug} doctors={doctors} value={choice} onChange={setChoice} />
          <div className="space-y-1">
            <Label htmlFor="book-name">Patient name</Label>
            <Input id="book-name" name="patientName" required maxLength={80} autoComplete="off" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="book-phone">Phone number</Label>
              <Input id="book-phone" name="phone" type="tel" required autoComplete="off" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="book-relation">Who owns the phone?</Label>
              <NativeSelect id="book-relation" name="relation" defaultValue="self">
                <option value="self">The patient</option>
                <option value="parent">Their child (patient is the parent)</option>
                <option value="child">Their parent (patient is the child)</option>
                <option value="spouse">Their partner</option>
                <option value="other">Someone else</option>
              </NativeSelect>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
            <span>
              Patient agreed to WhatsApp reminders
              <span className="block text-muted-foreground">Ask them first. A confirmation is sent now.</span>
            </span>
          </label>
          <Button type="submit" className="h-10 w-full cursor-pointer" disabled={busy || !choice.at}>{busy ? "Booking…" : "Book appointment"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
