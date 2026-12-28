"use server";

// Clinic settings are the owner's job (design 8.1). Every export re-checks that.
import postgres from "postgres";
import { revalidatePath } from "next/cache";
import { fromZonedTime } from "date-fns-tz";
import { z } from "zod";
import { requireClinicMember, type Membership } from "@/lib/auth";
import { asUser, type Tx } from "@/lib/db";
import { addMember, findOrInviteUser } from "@/lib/members";
import { audit } from "@/lib/privacy";

export type SettingsResult = { ok: true; warning?: string } | { ok: false; error: string };

class Refused extends Error {}

/** Owner check, input validation, a user-scoped transaction and an audit entry, in that order. */
async function change<S extends z.ZodType>(
  slug: string,
  schema: S,
  input: unknown,
  what: string,
  apply: (tx: Tx, data: z.output<S>, m: Membership) => Promise<string | void>,
): Promise<SettingsResult> {
  const m = await requireClinicMember(slug);
  if (m.role !== "owner") return { ok: false, error: "Only the clinic owner can change settings" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  let warning: string | void;
  try {
    warning = await asUser(m.user.id, async (tx) => {
      const w = await apply(tx, parsed.data, m);
      await audit(tx, { clinicId: m.clinic.id, userId: m.user.id, action: "update_settings", target: what });
      return w;
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath(`/c/${slug}`, "layout");
  return warning ? { ok: true, warning } : { ok: true };
}

const short = z.string().trim().max(300);
const whole = (min: number, max: number, label: string) =>
  z.number(`${label} must be a number`).int(`${label} must be a whole number`).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times must look like 09:00");

async function ownDoctor(tx: Tx, clinicId: string, doctorId: string) {
  const [d] = z.uuid().safeParse(doctorId).success
    ? await tx`select id from doctors where id = ${doctorId} and clinic_id = ${clinicId}`
    : [];
  if (!d) throw new Refused("Doctor not found");
}

export async function updateClinicProfile(slug: string, input: { name: string; address: string; phone: string }) {
  const schema = z.object({ name: short.min(1, "Enter the clinic's name"), address: short, phone: short });
  return change(slug, schema, input, "profile", async (tx, d, { clinic }) => {
    // Patients see the address and phone from `info`, so keep both copies in step.
    await tx`update clinics set name = ${d.name}, address = ${d.address}, phone = ${d.phone},
      info = info || ${tx.json({ address: d.address, phone: d.phone })} where id = ${clinic.id}`;
  });
}

export async function updateBotSettings(
  slug: string,
  input: {
    reminderHours: number[]; cutoffMinutes: number; maxRecipients: number; horizonDays: number; retentionDays: number;
    openingHours: string; parking: string; fees: string; website: string;
  },
) {
  const schema = z.object({
    reminderHours: z.array(z.number("Reminder times must be numbers")
      .min(0.25, "Reminders must be at least 15 minutes before")
      .max(168, "Reminders can be at most 168 hours (7 days) before"))
      .max(4, "Up to 4 reminders"),
    cutoffMinutes: whole(0, 1440, "Waitlist cut-off"),
    maxRecipients: whole(1, 50, "Patients offered each slot"),
    horizonDays: whole(1, 60, "Days bookable ahead"),
    retentionDays: whole(30, 3650, "Days to keep messages"),
    openingHours: short, parking: short, fees: short, website: short,
  });
  return change(slug, schema, input, "bot", async (tx, d, { clinic }) => {
    const offsets = [...new Set(d.reminderHours.map((h) => Math.round(h * 60)))].sort((a, b) => b - a);
    const info = { opening_hours: d.openingHours, parking: d.parking, fees: d.fees, website: d.website };
    await tx`update clinics set reminder_offsets_minutes = ${offsets},
      waitlist_offer_cutoff_minutes = ${d.cutoffMinutes}, waitlist_max_recipients = ${d.maxRecipients},
      booking_horizon_days = ${d.horizonDays}, message_retention_days = ${d.retentionDays},
      info = info || ${tx.json(info as postgres.JSONValue)}
      where id = ${clinic.id}`;
  });
}

export async function upsertDoctor(
  slug: string,
  input: { id?: string; name: string; specialty: string; slotMinutes: number; active: boolean },
) {
  const schema = z.object({
    id: z.uuid().optional(),
    name: z.string().trim().min(1, "Enter the doctor's name").max(60),
    specialty: z.string().trim().max(40),
    slotMinutes: whole(5, 240, "Appointment length"),
    active: z.boolean(),
  });
  return change(slug, schema, input, "doctor", async (tx, d, { clinic }) => {
    if (d.id) {
      await ownDoctor(tx, clinic.id, d.id);
      await tx`update doctors set name = ${d.name}, specialty = ${d.specialty || null}, slot_minutes = ${d.slotMinutes},
        active = ${d.active} where id = ${d.id}`;
    } else {
      await tx`insert into doctors (clinic_id, name, specialty, slot_minutes, active)
        values (${clinic.id}, ${d.name}, ${d.specialty || null}, ${d.slotMinutes}, ${d.active})`;
    }
  });
}

export async function setDoctorHours(slug: string, doctorId: string, rows: { weekday: number; start: string; end: string }[]) {
  const schema = z.array(z.object({ weekday: z.number().int().min(0).max(6), start: hhmm, end: hhmm })
    .refine((r) => r.end > r.start, "Each session must end after it starts"))
    .max(28);
  return change(slug, schema, rows, "hours", async (tx, sessions, { clinic }) => {
    await ownDoctor(tx, clinic.id, doctorId);
    const sorted = [...sessions].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    if (sorted.some((s, i) => i > 0 && sorted[i - 1].weekday === s.weekday && s.start < sorted[i - 1].end)) {
      throw new Refused("Two sessions on the same day overlap");
    }
    await tx`delete from doctor_hours where doctor_id = ${doctorId}`;
    for (const s of sorted) {
      await tx`insert into doctor_hours (clinic_id, doctor_id, weekday, start_time, end_time)
        values (${clinic.id}, ${doctorId}, ${s.weekday}, ${s.start}, ${s.end})`;
    }
  });
}

export async function addTimeOff(slug: string, doctorId: string, input: { from: string; to: string; reason: string }) {
  const local = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a start and an end");
  const schema = z.object({ from: local, to: local, reason: z.string().trim().max(100) })
    .refine((d) => d.to > d.from, "Time off must end after it starts");
  return change(slug, schema, input, "time_off", async (tx, d, { clinic }) => {
    await ownDoctor(tx, clinic.id, doctorId);
    const start = fromZonedTime(d.from, clinic.timezone);
    const end = fromZonedTime(d.to, clinic.timezone);
    await tx`insert into doctor_time_off (clinic_id, doctor_id, starts_at, ends_at, reason)
      values (${clinic.id}, ${doctorId}, ${start}, ${end}, ${d.reason || null})`;
    const [{ n }] = await tx`select count(*)::int as n from appointments
      where doctor_id = ${doctorId} and status in ('booked', 'confirmed') and starts_at < ${end} and ends_at > ${start}`;
    if (n) return `Saved, but ${n} appointment${n === 1 ? " is" : "s are"} already booked in that time. Move or cancel from the Calendar.`;
  });
}

export async function removeTimeOff(slug: string, timeOffId: string) {
  return change(slug, z.uuid("Not found"), timeOffId, "time_off", async (tx, id, { clinic }) => {
    await tx`delete from doctor_time_off where id = ${id} and clinic_id = ${clinic.id}`;
  });
}

export async function inviteStaff(slug: string, email: string, role: "owner" | "staff"): Promise<SettingsResult> {
  const m = await requireClinicMember(slug);
  if (m.role !== "owner") return { ok: false, error: "Only the clinic owner can invite people" };
  const schema = z.object({ email: z.email("Enter a valid email address"), role: z.enum(["owner", "staff"]) });
  const input = schema.safeParse({ email: email.trim().toLowerCase(), role });
  if (!input.success) return { ok: false, error: input.error.issues[0].message };
  let userId: string;
  try {
    userId = await findOrInviteUser(input.data.email);
  } catch (e) {
    console.error("invite failed", e);
    return { ok: false, error: "The invitation could not be sent. Please try again." };
  }
  if (userId === m.user.id) return { ok: false, error: "You can't change your own role" };
  return change(slug, z.string(), userId, "invite", (tx, id) => addMember(tx, m.clinic.id, id, input.data.role));
}

export async function removeStaff(slug: string, userId: string) {
  return change(slug, z.uuid("Not found"), userId, "remove_member", async (tx, id, { clinic, user }) => {
    if (id === user.id) throw new Refused("You can't remove yourself");
    await tx`delete from clinic_members where clinic_id = ${clinic.id} and user_id = ${id}`;
  });
}
