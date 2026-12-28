"use server";

// FloeAI staff only. Every export checks that before doing anything.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { deliver } from "@/lib/channels/deliver";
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
  country: z.enum(["GB", "ZA"]),
  ownerEmail: z.string().trim().toLowerCase().pipe(z.email("Enter the owner's email address")),
});

export async function createClinic(input: z.input<typeof newClinic>): Promise<AdminResult & { id?: string }> {
  const admin = await requirePlatformAdmin();
  const parsed = newClinic.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  const timezone = d.country === "ZA" ? "Africa/Johannesburg" : "Europe/London";
  const info = { opening_hours: "Mon–Fri, 9am–5pm" };

  let clinicId: string;
  try {
    clinicId = await asUser(admin.id, async (tx) => {
      const [c] = await tx`insert into clinics (name, slug, country, timezone, info)
        values (${d.name}, ${d.slug}, ${d.country}, ${timezone}, ${tx.json(info)}) returning id`;
      await audit(tx, { clinicId: c.id, userId: admin.id, action: "update_settings", target: "clinic_created" });
      return c.id as string;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { ok: false, error: "That web address is already taken" };
    throw e;
  }
  revalidatePath("/admin", "layout");
  try {
    const userId = await findOrInviteUser(d.ownerEmail);
    await asUser(admin.id, (tx) => addMember(tx, clinicId, userId, "owner"));
  } catch (e) {
    console.error("owner invite failed", e);
    return { ok: true, id: clinicId, warning: "Clinic created, but the owner's invitation could not be sent. Invite them from the clinic's Settings." };
  }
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

/** Sends a plain message over the clinic's real number, whatever mode the clinic is in. */
export async function sendTestMessage(clinicId: string, toPhone: string): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  if (!id.safeParse(clinicId).success) return { ok: false, error: "Clinic not found" };
  try {
    return await asUser(admin.id, async (tx): Promise<AdminResult> => {
      const clinic = await getClinic(tx, clinicId);
      if (!clinic.wa_phone_number_id || !clinic.wa_access_token_encrypted) return { ok: false, error: "Connect a WhatsApp number first" };
      const phone = normalisePhone(toPhone, clinic.country);
      if (!phone) return { ok: false, error: "Enter a valid phone number" };
      const [contact] = await tx`insert into contacts (clinic_id, phone) values (${clinicId}, ${phone})
        on conflict (clinic_id, phone) do update set is_simulator = false returning id, phone, opted_out`;
      if (contact.opted_out) return { ok: false, error: "That number has opted out" };
      const channel = whatsappChannel({ phoneNumberId: clinic.wa_phone_number_id, token: decryptSecret(clinic.wa_access_token_encrypted) });
      await deliver(tx, clinic, { id: contact.id, phone }, [{ kind: "text", body: "FloeAI test message ✅" }], channel);
      return { ok: true };
    });
  } catch (e) {
    if (!(e instanceof WhatsAppError)) throw e;
    revalidatePath("/admin", "layout");
    if (e.code === 190) return { ok: false, error: "Meta rejected the access token. Create a new one and save it again." };
    if (e.code === 131047) return { ok: false, error: "Outside the 24 hours window: message this number first from your phone, then try again." };
    return { ok: false, error: e.message };
  }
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

export async function upsertRate(country: "GB" | "ZA", category: "service" | "utility" | "marketing", usd: number, effectiveFrom: string): Promise<AdminResult> {
  const admin = await requirePlatformAdmin();
  const parsed = z.object({
    country: z.enum(["GB", "ZA"]),
    category: z.enum(["service", "utility", "marketing"]),
    usd: z.number("Enter a price").min(0, "Price can't be negative").max(10, "Price looks too high"),
    effectiveFrom: z.iso.date("Choose a date"),
  }).safeParse({ country, category, usd, effectiveFrom });
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  await asUser(admin.id, (tx) => tx`insert into message_rates (country, category, usd_per_message, effective_from)
    values (${d.country}, ${d.category}, ${d.usd}, ${d.effectiveFrom})
    on conflict (country, category, effective_from) do update set usd_per_message = excluded.usd_per_message`);
  return done();
}
