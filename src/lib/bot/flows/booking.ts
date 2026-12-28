import {
  bookAppointment, daysWithSlotsFor, freeSlotsFor, rescheduleAppointment, type DoctorChoice, type FreeSlot, type PendingSend,
} from "../../booking";
import { createPatient, getPatientForContact, listPatients } from "../../repo/contacts";
import { getDoctor, listActiveDoctors, type Doctor } from "../../repo/doctors";
import { formatDay, formatSlot, formatSlotParts, localDate } from "../../time";
import type { BotCtx } from "../context";
import { makeId, type Outbound, type Relation, type Row } from "../types";
import { buttons, list, text } from "../ui";
import { showMenu } from "./menu";

const PAGE = 8; // rows per page when paginating (leaves room for "Any" + "More")
const MAX_DIRECT = 9; // items that fit with an "Any" row

// ── Who is it for ──
export async function startBooking(ctx: BotCtx): Promise<Outbound[]> {
  const patients = await listPatients(ctx.tx, ctx.contact.id);
  ctx.state = { step: "idle", reschedulingId: undefined };
  if (patients.length === 0) {
    ctx.state.step = "ask_name";
    return [text("What's the patient's full name?")];
  }
  if (patients.length === 1) {
    ctx.state.patientId = patients[0].id;
    return doctorStep(ctx);
  }
  ctx.state.step = "pick_patient";
  const rows: Row[] = patients.slice(0, MAX_DIRECT).map((p) => ({ id: makeId({ type: "patient", patientId: p.id }), title: p.name }));
  rows.push({ id: "pat:new", title: "Someone else" });
  return [list("Who is this appointment for?", "Choose person", rows)];
}

export async function onPatient(ctx: BotCtx, patientId: string): Promise<Outbound[]> {
  const p = await getPatientForContact(ctx.tx, ctx.contact.id, patientId);
  if (!p) return startBooking(ctx);
  ctx.state = { step: "idle", patientId: p.id };
  return doctorStep(ctx);
}

export function onNewPatient(ctx: BotCtx): Outbound[] {
  ctx.state = { step: "ask_other_name" };
  return [text("What's the patient's full name?")];
}

function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 60 ? name : null;
}

export async function onNameText(ctx: BotCtx, raw: string): Promise<Outbound[]> {
  const name = cleanName(raw);
  if (!name) return [text("Please type the patient's full name.")];
  if (ctx.state.step === "ask_name") {
    const p = await createPatient(ctx.tx, ctx.contact, name, "self");
    ctx.state = { step: "idle", patientId: p.id };
    return doctorStep(ctx);
  }
  ctx.state = { step: "ask_relation", pendingName: name };
  return [
    list(`How is ${name} related to you?`, "Choose", [
      { id: "rel:parent", title: "Parent" },
      { id: "rel:child", title: "Child" },
      { id: "rel:spouse", title: "Spouse or partner" },
      { id: "rel:other", title: "Other" },
    ]),
  ];
}

export async function onRelation(ctx: BotCtx, relation: Relation): Promise<Outbound[]> {
  if (ctx.state.step !== "ask_relation" || !ctx.state.pendingName) return startBooking(ctx);
  const p = await createPatient(ctx.tx, ctx.contact, ctx.state.pendingName, relation);
  ctx.state = { step: "idle", patientId: p.id };
  return doctorStep(ctx);
}

// ── Doctor ──
const doctorRow = (d: Doctor): Row => ({ id: makeId({ type: "doctor", choice: { id: d.id } }), title: d.name, ...(d.specialty ? { description: d.specialty } : {}) });

export async function doctorStep(ctx: BotCtx, page = 1): Promise<Outbound[]> {
  if (!ctx.state.patientId) return startBooking(ctx);
  const doctors = await listActiveDoctors(ctx.tx, ctx.clinic.id);
  if (doctors.length === 0) {
    return [text("Sorry, online booking isn't available right now. Please call the clinic."), ...showMenu(ctx)];
  }
  if (doctors.length === 1) return onDoctor(ctx, { id: doctors[0].id });
  ctx.state.step = "pick_doctor";
  ctx.state.specialty = undefined;
  if (doctors.length <= MAX_DIRECT) {
    return [list("Choose a doctor", "Doctors", [...doctors.map(doctorRow), { id: "doc:any", title: "Any doctor" }])];
  }
  const specialties = [...new Set(doctors.map((d) => d.specialty))];
  const useSpecialties =
    specialties.length >= 2 &&
    specialties.every((s) => s && doctors.filter((d) => d.specialty === s).length <= MAX_DIRECT);
  if (useSpecialties && page === 1) return specialtyStep(ctx, 1);
  return [pagedDoctors(doctors, page, "doc:any", "Any doctor")];
}

function pagedDoctors(doctors: Doctor[], page: number, anyId: string, anyTitle: string): Outbound {
  const start = (page - 1) * PAGE;
  const last = start + PAGE >= doctors.length;
  const slice = last ? doctors.slice(start, start + MAX_DIRECT) : doctors.slice(start, start + PAGE);
  const rows: Row[] = [...slice.map(doctorRow), { id: anyId, title: anyTitle }];
  if (!last) rows.push({ id: makeId({ type: "doctorPage", page: page + 1 }), title: "More doctors" });
  return list("Choose a doctor", "Doctors", rows);
}

export async function specialtyStep(ctx: BotCtx, page: number): Promise<Outbound[]> {
  const doctors = await listActiveDoctors(ctx.tx, ctx.clinic.id);
  const specs = [...new Set(doctors.map((d) => d.specialty).filter((s): s is string => !!s))].sort();
  ctx.state.step = "pick_specialty";
  const start = (page - 1) * PAGE;
  const fits = specs.length <= MAX_DIRECT;
  const slice = fits ? specs : specs.slice(start, start + PAGE);
  const rows: Row[] = slice.map((s) => ({ id: makeId({ type: "specialty", specialty: s }), title: s }));
  rows.push({ id: "doc:any", title: "Any doctor" });
  if (!fits && start + PAGE < specs.length) rows.push({ id: makeId({ type: "specialtyPage", page: page + 1 }), title: "More options" });
  return [list("What do you need?", "Choose", rows)];
}

export async function onSpecialty(ctx: BotCtx, specialty: string): Promise<Outbound[]> {
  if (!ctx.state.patientId) return startBooking(ctx);
  const doctors = (await listActiveDoctors(ctx.tx, ctx.clinic.id)).filter((d) => d.specialty === specialty);
  if (doctors.length === 0) return doctorStep(ctx);
  ctx.state.step = "pick_doctor";
  ctx.state.specialty = specialty;
  const anyId = makeId({ type: "doctor", choice: { any: true, specialty } });
  return [pagedDoctors(doctors, 1, anyId, `Any ${specialty}`)];
}

async function validChoice(ctx: BotCtx, choice: DoctorChoice): Promise<boolean> {
  if ("any" in choice) return true;
  const d = await getDoctor(ctx.tx, choice.id);
  return !!d && d.active && d.clinic_id === ctx.clinic.id;
}

export async function onDoctor(ctx: BotCtx, choice: DoctorChoice): Promise<Outbound[]> {
  if (!ctx.state.patientId) return startBooking(ctx);
  if (!(await validChoice(ctx, choice))) return doctorStep(ctx);
  ctx.state.doctor = choice;
  return dayStep(ctx);
}

// ── Day and time ──
export async function dayStep(ctx: BotCtx, intro?: string): Promise<Outbound[]> {
  const choice = ctx.state.doctor;
  if (!choice) return doctorStep(ctx);
  const days = await daysWithSlotsFor(ctx.tx, ctx.clinic, choice, ctx.now, 10);
  ctx.state.step = "pick_day";
  const before = intro ? [text(intro)] : [];
  if (days.length === 0) {
    return [
      ...before,
      buttons(`Sorry, no times are available in the next ${ctx.clinic.booking_horizon_days} days. Would you like to join the waitlist?`, [
        { id: "wl:join", title: "Join waitlist" },
        { id: "back", title: "Main menu" },
      ]),
    ];
  }
  const rows = days.map((d) => ({ id: makeId({ type: "day", date: d }), title: formatDay(d, ctx.clinic.timezone, ctx.now) }));
  return [...before, list("Choose a day", "Days", rows)];
}

export async function onDay(ctx: BotCtx, date: string): Promise<Outbound[]> {
  if (!ctx.state.doctor || !ctx.state.patientId) return startBooking(ctx);
  const slots = await freeSlotsFor(ctx.tx, ctx.clinic, ctx.state.doctor, date, ctx.now);
  if (slots.length === 0) return dayStep(ctx, "Sorry, there are no free times that day.");
  ctx.state.date = date;
  return [await timeList(ctx, date, slots)];
}

export async function onMoreTimes(ctx: BotCtx, after: Date): Promise<Outbound[]> {
  if (!ctx.state.doctor || !ctx.state.date) return startBooking(ctx);
  const slots = (await freeSlotsFor(ctx.tx, ctx.clinic, ctx.state.doctor, ctx.state.date, ctx.now)).filter((s) => s.at > after);
  if (slots.length === 0) return dayStep(ctx, "Sorry, there are no more free times that day.");
  return [await timeList(ctx, ctx.state.date, slots)];
}

async function timeList(ctx: BotCtx, date: string, slots: FreeSlot[]): Promise<Outbound> {
  ctx.state.step = "pick_time";
  const shown = slots.slice(0, MAX_DIRECT);
  const showDoctor = ctx.state.doctor && "any" in ctx.state.doctor;
  const names = new Map<string, string>();
  if (showDoctor) for (const d of await listActiveDoctors(ctx.tx, ctx.clinic.id)) names.set(d.id, d.name);
  const rows: Row[] = shown.map((s) => ({
    id: makeId({ type: "time", doctorId: s.doctorId, at: s.at, ...(ctx.state.reschedulingId ? { resched: true as const } : {}) }),
    title: formatSlotParts(s.at, ctx.clinic.timezone).time,
    ...(showDoctor && names.get(s.doctorId) ? { description: names.get(s.doctorId) } : {}),
  }));
  if (slots.length > shown.length) rows.push({ id: makeId({ type: "moreTimes", after: shown[shown.length - 1].at }), title: "Later times" });
  return list(`Choose a time on ${formatDay(date, ctx.clinic.timezone, ctx.now)}`, "Times", rows);
}

function matchesChoice(choice: DoctorChoice, doctor: Doctor): boolean {
  if ("id" in choice) return choice.id === doctor.id;
  return !choice.specialty || doctor.specialty === choice.specialty;
}

export async function onTime(ctx: BotCtx, doctorId: string, at: Date, resched = false): Promise<Outbound[]> {
  const { patientId, doctor: choice } = ctx.state;
  if (!patientId || !choice) return startBooking(ctx);
  // A time button from a different flow (booking vs reschedule) is from an old list: don't act on it.
  if (!!ctx.state.reschedulingId !== resched) return dayStep(ctx, "That list is out of date — here are the latest days.");
  const doctor = await getDoctor(ctx.tx, doctorId);
  if (!doctor || doctor.clinic_id !== ctx.clinic.id || !doctor.active || !matchesChoice(choice, doctor)) return dayStep(ctx);
  const patient = await getPatientForContact(ctx.tx, ctx.contact.id, patientId);
  if (!patient) return startBooking(ctx);

  const result = ctx.state.reschedulingId
    ? await rescheduleAppointment(ctx.tx, { appointmentId: ctx.state.reschedulingId, newDoctorId: doctorId, newStartsAt: at, now: ctx.now })
    : await bookAppointment(ctx.tx, {
        clinicId: ctx.clinic.id, doctorId, patientId, startsAt: at,
        source: ctx.channel === "simulator" ? "simulator" : "whatsapp", sendWhatsapp: true, now: ctx.now,
      });

  if (!result.ok) {
    const sorry =
      result.reason === "past" ? "Sorry, that time has already passed."
      : result.reason === "slot_taken" ? "Sorry, that time was just taken."
      : "Sorry, that time isn't available any more.";
    const date = localDate(at, ctx.clinic.timezone);
    ctx.state.date = date;
    const slots = await freeSlotsFor(ctx.tx, ctx.clinic, choice, date, ctx.now);
    if (slots.length === 0) return dayStep(ctx, sorry);
    return [text(sorry), await timeList(ctx, date, slots)];
  }
  const extra = (result as { pending?: PendingSend[] }).pending;
  if (extra) ctx.pending.push(...extra);
  const verb = ctx.state.reschedulingId ? "Moved" : "Booked";
  ctx.state = { step: "idle" };
  return [bookedMessage(ctx, verb, patient.name, doctor.name, at, result.appointmentId)];
}

export function bookedMessage(ctx: BotCtx, verb: "Booked" | "Moved", patient: string, doctor: string, at: Date, appointmentId: string): Outbound {
  const where = ctx.clinic.info?.address ?? ctx.clinic.address;
  const body = `✅ ${verb}: ${patient} with ${doctor}, ${formatSlot(at, ctx.clinic.timezone)}.` + (where ? `\n${where}` : "");
  return buttons(body, [
    { id: makeId({ type: "apptCancel", id: appointmentId }), title: "Cancel" },
    { id: makeId({ type: "apptResched", id: appointmentId }), title: "Reschedule" },
  ]);
}
