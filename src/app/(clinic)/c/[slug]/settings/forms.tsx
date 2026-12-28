"use client";

import { useRef, type ReactNode } from "react";
import { NativeSelect } from "@/components/native-select";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addTimeOff, inviteStaff, removeStaff, removeTimeOff, setDoctorHours, updateBotSettings, updateClinicProfile,
  upsertDoctor, type SettingsResult,
} from "./actions";

const DAYS = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]] as const;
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
      <Button type="submit" size="sm" disabled={busy}>{submit}</Button>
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

export function ProfileForm({ slug, clinic }: { slug: string; clinic: { name: string; address: string; phone: string } }) {
  return (
    <ActionForm submit="Save details" action={(f) => updateClinicProfile(slug, { name: s(f, "name"), address: s(f, "address"), phone: s(f, "phone") })}>
      <Field label="Clinic name" name="name" defaultValue={clinic.name} required />
      <Field label="Address" name="address" defaultValue={clinic.address} />
      <Field label="Phone" name="phone" defaultValue={clinic.phone} />
    </ActionForm>
  );
}

export function BotForm({
  slug, value,
}: {
  slug: string;
  value: {
    reminderHours: number[]; cutoffMinutes: number; maxRecipients: number; horizonDays: number; retentionDays: number;
    openingHours: string; parking: string; fees: string; website: string;
  };
}) {
  return (
    <ActionForm
      submit="Save"
      action={(f) =>
        updateBotSettings(slug, {
          reminderHours: s(f, "reminderHours").split(",").map((x) => x.trim()).filter(Boolean).map(Number),
          cutoffMinutes: Number(s(f, "cutoffMinutes")),
          maxRecipients: Number(s(f, "maxRecipients")),
          horizonDays: Number(s(f, "horizonDays")),
          retentionDays: Number(s(f, "retentionDays")),
          openingHours: s(f, "openingHours"), parking: s(f, "parking"), fees: s(f, "fees"), website: s(f, "website"),
        })}
    >
      <h3 className="font-medium">Reminders and waitlist</h3>
      <Field label="Send reminders this many hours before" name="reminderHours" defaultValue={value.reminderHours.join(", ")} hint="Separate with commas, e.g. 24, 2. Leave empty for no reminders." />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Stop offering a freed time (minutes before)" name="cutoffMinutes" type="number" defaultValue={value.cutoffMinutes} required />
        <Field label="Patients offered each freed time" name="maxRecipients" type="number" defaultValue={value.maxRecipients} required hint="Each offer is a paid message." />
        <Field label="Days patients can book ahead" name="horizonDays" type="number" defaultValue={value.horizonDays} required />
        <Field label="Days to keep chat messages" name="retentionDays" type="number" defaultValue={value.retentionDays} required />
      </div>
      <h3 className="pt-2 font-medium">What patients see under “Clinic info”</h3>
      <Field label="Opening hours" name="openingHours" defaultValue={value.openingHours} />
      <Field label="Parking" name="parking" defaultValue={value.parking} />
      <Field label="Fees" name="fees" defaultValue={value.fees} />
      <Field label="Website" name="website" defaultValue={value.website} />
    </ActionForm>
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

export function HoursForm({ slug, doctorId, hours }: { slug: string; doctorId: string; hours: { weekday: number; start: string; end: string }[] }) {
  return (
    <ActionForm
      submit="Save hours"
      action={(f) => {
        const rows = DAYS.flatMap(([weekday]) =>
          [0, 1].map((i) => ({ weekday, start: s(f, `s${weekday}-${i}`), end: s(f, `e${weekday}-${i}`) })).filter((r) => r.start || r.end));
        return setDoctorHours(slug, doctorId, rows);
      }}
    >
      <p className="text-xs text-muted-foreground">Use the second pair for a split shift (e.g. after lunch). Leave a day empty if closed.</p>
      <div className="space-y-1 overflow-x-auto">
        {DAYS.map(([weekday, label]) => {
          const sessions = hours.filter((h) => h.weekday === weekday);
          return (
            <div key={weekday} className="flex items-center gap-2 text-sm">
              <span className="w-24 shrink-0">{label}</span>
              {[0, 1].map((i) => (
                <span key={i} className="flex items-center gap-1">
                  <Input aria-label={`${label} session ${i + 1} start`} type="time" name={`s${weekday}-${i}`} defaultValue={sessions[i]?.start} className="w-36" />
                  –
                  <Input aria-label={`${label} session ${i + 1} end`} type="time" name={`e${weekday}-${i}`} defaultValue={sessions[i]?.end} className="w-36" />
                </span>
              ))}
            </div>
          );
        })}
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
    <ActionForm className="flex flex-wrap items-end gap-3" submit="Send invite" reset action={(f) => inviteStaff(slug, s(f, "email"), s(f, "role") as "staff")}>
      <Field label="Email" name="email" type="email" required />
      <div className="space-y-1">
        <Label htmlFor="f-role">Role</Label>
        <NativeSelect id="f-role" name="role" defaultValue="staff">
          <option value="staff">Front desk (staff)</option>
          <option value="owner">Owner</option>
        </NativeSelect>
      </div>
    </ActionForm>
  );
}
