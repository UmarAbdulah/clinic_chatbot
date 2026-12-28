import type { Tx } from "../db";

export type ClinicInfo = {
  address?: string;
  opening_hours?: string;
  phone?: string;
  parking?: string;
  fees?: string;
  website?: string;
};

export type Clinic = {
  id: string;
  name: string;
  slug: string;
  country: "GB" | "ZA";
  timezone: string;
  address: string | null;
  phone: string | null;
  channel_mode: "simulator" | "whatsapp";
  wa_phone_number_id: string | null;
  wa_business_account_id: string | null;
  wa_access_token_encrypted: string | null;
  reminder_offsets_minutes: number[];
  waitlist_offer_cutoff_minutes: number;
  waitlist_max_recipients: number;
  booking_horizon_days: number;
  info: ClinicInfo;
  message_retention_days: number;
  active: boolean;
};

export async function getClinic(tx: Tx, id: string): Promise<Clinic> {
  const [c] = await tx<Clinic[]>`select * from clinics where id = ${id}`;
  if (!c) throw new Error(`Clinic ${id} not found`);
  return c;
}

export async function getClinicBySlug(tx: Tx, slug: string): Promise<Clinic | null> {
  const [c] = await tx<Clinic[]>`select * from clinics where slug = ${slug}`;
  return c ?? null;
}

export async function getClinicByPhoneNumberId(tx: Tx, phoneNumberId: string): Promise<Clinic | null> {
  const [c] = await tx<Clinic[]>`select * from clinics where wa_phone_number_id = ${phoneNumberId} and active`;
  return c ?? null;
}
