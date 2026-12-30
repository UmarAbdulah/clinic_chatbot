"use server";

// FloeAI staff only. Every export checks that before doing anything.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isPlatformAdmin as isAdminAccount, requirePlatformAdmin } from "@/lib/auth";
import { asService, asUser } from "@/lib/db";
import { whatsappChannel, WhatsAppError } from "@/lib/channels/whatsapp";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { addMember, findOrInviteUser } from "@/lib/members";
import { normalisePhone } from "@/lib/phone";
import { getClinic } from "@/lib/repo/clinics";
import { audit } from "@/lib/privacy";

export type AdminResult = { ok: true; warning?: string } | { ok: false; error: string };

const id = z.uuid("Clinic not found");
const purposes = ["reminder", "waitlist_offer", "staff_booking_confirm"] as const;
const first = (e: z.ZodError) => e.issues[0].message;
const done = (): AdminResult => {
  revalidatePath("/admin", "layout");
  return { ok: true };
};

const newClinic = z.object({
  name: z.string().trim().min(1, "Enter the clinic's name").max(100),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Web address: lower-case letters, numbers and hyphens only").max(50),
  ownerEmail: z.string().trim().toLowerCase().pipe(z.email("Enter the login email address")),
});

export async function createClinic(input: z.input<typeof newClinic>): Promise<AdminResult & { id?: string }> {
  const admin = await requirePlatformAdmin();
  const parsed = newClinic.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  const info = { opening_hours: "Mon–Fri, 9am–5pm" };

  const [taken] = await asUser(admin.id, (tx) => tx`select 1 from clinics where slug = ${d.slug}`);
  if (taken) return { ok: false, error: "That web address is already taken" };

  // Invite first: an admin cannot add a login later, so never leave a clinic without one.
  let userId: string;
  try {
    userId = await findOrInviteUser(d.ownerEmail);
  } catch (e) {
    console.error("owner invite failed", e);
    return { ok: false, error: "The invitation could not be sent, so nothing was created. Please try again." };
  }
  if (await isAdminAccount(userId)) return { ok: false, error: "That is a FloeAI admin account. Use the clinic's own email address." };

  let clinicId: string;
  try {
    // The one place an admin action writes a login: for a clinic made in this same transaction, so it holds no data.
    clinicId = await asService(async (tx) => {
      const [c] = await tx`insert into clinics (name, slug, country, timezone, info)
        values (${d.name}, ${d.slug}, 'GB', 'Europe/London', ${tx.json(info)}) returning id`;
      await addMember(tx, c.id, userId, "owner");
      await audit(tx, { clinicId: c.id, userId: admin.id, action: "update_settings", target: "clinic_created" });
      return c.id as string;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { ok: false, error: "That web address is already taken" };
    throw e;
  }
  revalidatePath("/admin", "layout");
  return { ok: true, id: clinicId };
}

const connection = z.object({
  phoneNumberId: z.string().trim().regex(/^\d{5,20}$/, "Phone number ID should be digits only"),
  wabaId: z.string().trim().regex(/^\d{3,20}$/, "WhatsApp Business Account ID should be digits only"),
  token: z.string().trim().min(10, "Paste the access token").max(1000),
});

export async function connectWhatsApp(clinicId: string, input: z.input<typeof connection>): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  const parsed = connection.safeParse(input);
  if (!id.safeParse(clinicId).success || !parsed.success) return { ok: false, error: parsed.error ? first(parsed.error) : "Clinic not found" };
  const d = parsed.data;
  try {
    await asUser(admin.id, async (tx) => {
      await tx`update clinics set wa_phone_number_id = ${d.phoneNumberId}, wa_business_account_id = ${d.wabaId},
        wa_access_token_encrypted = ${encryptSecret(d.token)}, wa_token_invalid = false where id = ${clinicId}`;
      await audit(tx, { clinicId, userId: admin.id, action: "update_settings", target: "whatsapp_connection" });
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { ok: false, error: "That phone number ID is already used by another clinic" };
    throw e;
  }
  return done();
}

/**
 * Sends a plain message over the clinic's real number, whatever mode the clinic is in.
 * It is deliberately not recorded as a contact or message: those are patient data.
 */
export async function sendTestMessage(clinicId: string, toPhone: string): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  if (!id.safeParse(clinicId).success) return { ok: false, error: "Clinic not found" };
  const clinic = await asUser(admin.id, (tx) => getClinic(tx, clinicId));
  if (!clinic.wa_phone_number_id || !clinic.wa_access_token_encrypted) return { ok: false, error: "Connect a WhatsApp number first" };
  const phone = normalisePhone(toPhone);
  if (!phone) return { ok: false, error: "Enter a valid phone number" };
  // Server-side check only, so that opting out is still honoured. Nothing about the person is returned.
  const [optedOut] = await asService((tx) => tx`select 1 from contacts where clinic_id = ${clinicId} and phone = ${phone} and opted_out`);
  if (optedOut) return { ok: false, error: "That number can't receive test messages" };

  const channel = whatsappChannel({ phoneNumberId: clinic.wa_phone_number_id, token: decryptSecret(clinic.wa_access_token_encrypted) });
  try {
    await channel.send(phone, { kind: "text", body: "FloeAI test message ✅" }, {});
  } catch (e) {
    if (!(e instanceof WhatsAppError)) throw e;
    if (e.code === 190) {
      await asUser(admin.id, (tx) => tx`update clinics set wa_token_invalid = true where id = ${clinicId}`);
      revalidatePath("/admin", "layout");
      return { ok: false, error: "Meta rejected the access token. Create a new one and save it again." };
    }
    if (e.code === 131047) return { ok: false, error: "Outside the 24 hours window: message this number first from your phone, then try again." };
    return { ok: false, error: e.message };
  }
  await asUser(admin.id, (tx) => audit(tx, { clinicId, userId: admin.id, action: "update_settings", target: "test_message" }));
  return done();
}

export async function setTemplate(clinicId: string, purpose: (typeof purposes)[number], name: string, approved: boolean, language = "en_GB"): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  const parsed = z.object({
    clinicId: id,
    purpose: z.enum(purposes),
    name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, "Template names use lower-case letters, numbers and underscores"),
    language: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Language looks like en_GB"),
    approved: z.boolean(),
  }).safeParse({ clinicId, purpose, name, approved, language });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  await asUser(admin.id, (tx) => tx`insert into wa_templates (clinic_id, purpose, name, language, approved)
    values (${d.clinicId}, ${d.purpose}, ${d.name}, ${d.language}, ${d.approved})
    on conflict (clinic_id, purpose) do update set name = excluded.name, language = excluded.language, approved = excluded.approved`);
  return done();
}

export async function setChannelMode(clinicId: string, mode: "simulator" | "whatsapp"): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  if (!id.safeParse(clinicId).success || !["simulator", "whatsapp"].includes(mode)) return { ok: false, error: "Clinic not found" };
  const result = await asUser(admin.id, async (tx): Promise<AdminResult> => {
    const clinic = await getClinic(tx, clinicId);
    if (mode === "whatsapp") {
      if (!clinic.wa_phone_number_id || !clinic.wa_access_token_encrypted) return { ok: false, error: "Connect a WhatsApp number first" };
      const approved = (await tx`select purpose from wa_templates where clinic_id = ${clinicId} and approved`).map((r) => r.purpose);
      const missing = purposes.filter((p) => !approved.includes(p));
      if (missing.length) return { ok: false, error: `Templates not approved yet: ${missing.join(", ")}` };
    }
    await tx`update clinics set channel_mode = ${mode} where id = ${clinicId}`;
    await audit(tx, { clinicId, userId: admin.id, action: "update_settings", target: `channel_mode:${mode}` });
    return { ok: true };
  });
  if (result.ok) revalidatePath("/admin", "layout");
  return result;
}

export async function upsertRate(category: "service" | "utility" | "marketing", usd: number, effectiveFrom: string): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  const parsed = z.object({
    category: z.enum(["service", "utility", "marketing"]),
    usd: z.number("Enter a price").min(0, "Price can't be negative").max(10, "Price looks too high"),
    effectiveFrom: z.iso.date("Choose a date"),
  }).safeParse({ category, usd, effectiveFrom });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  await asUser(admin.id, (tx) => tx`insert into message_rates (country, category, usd_per_message, effective_from)
    values ('GB', ${d.category}, ${d.usd}, ${d.effectiveFrom})
    on conflict (country, category, effective_from) do update set usd_per_message = excluded.usd_per_message`);
  return done();
}
