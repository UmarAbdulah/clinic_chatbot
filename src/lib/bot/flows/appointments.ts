import { cancelAppointment, setAppointmentStatus } from "../../booking";
import { formatSlot } from "../../time";
import type { BotCtx } from "../context";
import { makeId, type Outbound } from "../types";
import { buttons, list, text } from "../ui";
import { dayStep } from "./booking";
import { fallback, showMenu } from "./menu";

type OwnedAppt = { id: string; status: string; starts_at: Date; doctor_id: string; patient_id: string; patient: string; doctor: string };

/** The appointment, only if it belongs to one of this contact's patients. */
async function owned(ctx: BotCtx, id: string): Promise<OwnedAppt | null> {
  const [a] = await ctx.tx<OwnedAppt[]>`
    select a.id, a.status, a.starts_at, a.doctor_id, a.patient_id, p.name as patient, d.name as doctor
    from appointments a join patients p on p.id = a.patient_id join doctors d on d.id = a.doctor_id
    where a.id = ${id} and p.contact_id = ${ctx.contact.id} and a.clinic_id = ${ctx.clinic.id}`;
  return a ?? null;
}

const isActive = (a: OwnedAppt) => a.status === "booked" || a.status === "confirmed";
const alreadyCancelled = (): Outbound => text("This appointment is already cancelled.");
const alreadyPassed = (): Outbound => text("This appointment has already passed.");

export async function myAppointments(ctx: BotCtx): Promise<Outbound[]> {
  const rows = await ctx.tx<OwnedAppt[]>`
    select a.id, a.status, a.starts_at, a.doctor_id, a.patient_id, p.name as patient, d.name as doctor
    from appointments a join patients p on p.id = a.patient_id join doctors d on d.id = a.doctor_id
    where p.contact_id = ${ctx.contact.id} and a.status in ('booked', 'confirmed') and a.starts_at > ${ctx.now}
    order by a.starts_at limit 10`;
  ctx.state = { step: "idle" };
  if (rows.length === 0) return [text("You have no upcoming appointments."), ...showMenu(ctx)];
  return [
    list(
      "Your upcoming appointments",
      "View",
      rows.map((a) => ({
        id: makeId({ type: "appt", id: a.id }),
        title: formatSlot(a.starts_at, ctx.clinic.timezone),
        description: `${a.patient} · ${a.doctor}`,
      })),
    ),
  ];
}

export async function showAppointment(ctx: BotCtx, id: string): Promise<Outbound[]> {
  const a = await owned(ctx, id);
  if (!a) return fallback(ctx);
  if (!isActive(a)) return [alreadyCancelled(), ...showMenu(ctx)];
  return [
    buttons(`${a.patient} with ${a.doctor}, ${formatSlot(a.starts_at, ctx.clinic.timezone)}`, [
      { id: makeId({ type: "apptCancel", id: a.id }), title: "Cancel" },
      { id: makeId({ type: "apptResched", id: a.id }), title: "Reschedule" },
      { id: "back", title: "Back" },
    ]),
  ];
}

export async function cancel(ctx: BotCtx, id: string): Promise<Outbound[]> {
  const a = await owned(ctx, id);
  if (!a) return fallback(ctx);
  if (a.starts_at <= ctx.now) return [alreadyPassed()];
  const r = await cancelAppointment(ctx.tx, { appointmentId: a.id, by: "patient", now: ctx.now });
  if (!r.cancelled) return [alreadyCancelled()];
  ctx.pending.push(...r.pending);
  return [text("Cancelled. We hope to see you another time."), ...showMenu(ctx)];
}

export async function reschedule(ctx: BotCtx, id: string): Promise<Outbound[]> {
  const a = await owned(ctx, id);
  if (!a) return fallback(ctx);
  if (!isActive(a)) return [alreadyCancelled()];
  if (a.starts_at <= ctx.now) return [alreadyPassed()];
  ctx.state = { step: "idle", patientId: a.patient_id, doctor: { id: a.doctor_id }, reschedulingId: a.id };
  return dayStep(ctx, `Let's move ${a.patient}'s appointment with ${a.doctor}.`);
}

export async function confirm(ctx: BotCtx, id: string): Promise<Outbound[]> {
  const a = await owned(ctx, id);
  if (!a) return fallback(ctx);
  if (!isActive(a)) return [alreadyCancelled()];
  await setAppointmentStatus(ctx.tx, a.id, "confirmed");
  return [text(`Thanks, see you ${formatSlot(a.starts_at, ctx.clinic.timezone)}.`)];
}
