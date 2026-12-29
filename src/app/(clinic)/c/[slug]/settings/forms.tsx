"use client";

import { useRef, type ReactNode } from "react";
import { NativeSelect } from "@/components/native-select";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addTimeOff, inviteStaff, removeStaff, removeTimeOff, upsertDoctor, type SettingsResult,
} from "./actions";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");

/** A form that calls a server action and reports the result. */
function ActionForm({
  action, children, submit, reset, className = "space-y-3",
}: {
  action: (f: FormData) => Promise<SettingsResult>;
  children: ReactNode;
  submit: string;
  reset?: boolean;
  className?: string;
}) {
  const { busy, run } = useRun();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      className={className}
      // onSubmit rather than `action`, so React doesn't clear the fields after saving.
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => action(f), "Saved", () => reset && ref.current?.reset());
      }}
    >
      {children}
      <Button type="submit" className="h-11" disabled={busy}>{submit}</Button>
    </form>
  );
}

function Field({ label, name, hint, ...props }: { label: string; name: string; hint?: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`f-${name}`}>{label}</Label>
      <Input id={`f-${name}`} name={name} {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function DoctorForm({ slug, doctor }: { slug: string; doctor?: { id: string; name: string; specialty: string; slotMinutes: number; active: boolean } }) {
  const key = doctor?.id ?? "new";
  return (
    <ActionForm
      className="flex flex-wrap items-end gap-3"
      submit={doctor ? "Save doctor" : "Add doctor"}
      reset={!doctor}
      action={(f) =>
        upsertDoctor(slug, {
          id: doctor?.id, name: s(f, `name-${key}`), specialty: s(f, `specialty-${key}`),
          slotMinutes: Number(s(f, `slot-${key}`)), active: s(f, `active-${key}`) !== "no",
        })}
    >
      <Field label="Name" name={`name-${key}`} defaultValue={doctor?.name} required />
      <Field label="Title or specialty" name={`specialty-${key}`} defaultValue={doctor?.specialty} />
      <div className="w-28"><Field label="Minutes each" name={`slot-${key}`} type="number" defaultValue={doctor?.slotMinutes ?? 15} required /></div>
      <div className="space-y-1">
        <Label htmlFor={`f-active-${key}`}>Taking bookings</Label>
        <NativeSelect id={`f-active-${key}`} name={`active-${key}`} defaultValue={doctor?.active === false ? "no" : "yes"}>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </NativeSelect>
      </div>
    </ActionForm>
  );
}

export function TimeOffForm({ slug, doctorId }: { slug: string; doctorId: string }) {
  return (
    <ActionForm
      className="flex flex-wrap items-end gap-3"
      submit="Add time off"
      reset
      action={(f) => addTimeOff(slug, doctorId, { from: s(f, `from-${doctorId}`), to: s(f, `to-${doctorId}`), reason: s(f, `reason-${doctorId}`) })}
    >
      <Field label="From" name={`from-${doctorId}`} type="datetime-local" required />
      <Field label="To" name={`to-${doctorId}`} type="datetime-local" required />
      <Field label="Reason (optional)" name={`reason-${doctorId}`} />
    </ActionForm>
  );
}

export function RemoveButton({ slug, kind, id, confirm }: { slug: string; kind: "staff" | "timeOff"; id: string; confirm: string }) {
  const { busy, run } = useRun();
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={busy}
      onClick={() => window.confirm(confirm) && run(() => (kind === "staff" ? removeStaff(slug, id) : removeTimeOff(slug, id)), "Removed")}
    >
      Remove
    </Button>
  );
}

export function InviteForm({ slug }: { slug: string }) {
  return (
    <ActionForm className="flex flex-wrap items-end gap-3" submit="Send invite" reset action={(f) => inviteStaff(slug, s(f, "email"))}>
      <Field label="Email" name="email" type="email" required />
    </ActionForm>
  );
}
