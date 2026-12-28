import "./wire";
import { asService, type Tx } from "./db";
import type { Clinic } from "./repo/clinics";
import type { Inbound, Outbound } from "./bot/types";
import { channelFor } from "./channels/deliver";
import { sendDueReminders } from "./reminders";
import { processInbound } from "./whatsapp/process";

/** Thrown when someone tries to use the simulator as a real patient. */
export class RealPatientError extends Error {
  constructor() {
    super("That number belongs to a real patient. Use a made-up number in the simulator.");
  }
}

export type ChatMessage = {
  id: string;
  direction: "in" | "out";
  body: Inbound | Outbound | null;
  created_at: Date;
};

async function demoContact(tx: Tx, clinicId: string, phone: string): Promise<{ id: string } | null> {
  const [c] = await tx`select id, is_simulator from contacts where clinic_id = ${clinicId} and phone = ${phone}`;
  if (!c) return null;
  if (!c.is_simulator) throw new RealPatientError();
  return { id: c.id };
}

export async function simulatorHistory(clinic: Clinic, phone: string): Promise<ChatMessage[]> {
  return asService(async (tx) => {
    const contact = await demoContact(tx, clinic.id, phone);
    if (!contact) return [];
    return tx<ChatMessage[]>`select id, direction, body, created_at from messages
      where clinic_id = ${clinic.id} and contact_id = ${contact.id} order by created_at`;
  });
}

export async function simulatorSend(clinic: Clinic, phone: string, inbound: Inbound, now: Date): Promise<Outbound[]> {
  await asService((tx) => demoContact(tx, clinic.id, phone));
  const r = await processInbound(clinic, { from: phone, waMessageId: null, inbound }, now, "simulator");
  return r?.replies ?? [];
}

/** Forgets the demo chat (messages and the bot's place in the flow). Bookings stay. */
export async function simulatorReset(clinic: Clinic, phone: string): Promise<void> {
  await asService(async (tx) => {
    const contact = await demoContact(tx, clinic.id, phone);
    if (!contact) return;
    await tx`delete from messages where contact_id = ${contact.id}`;
    await tx`update conversations set state = '{"step":"idle"}'::jsonb, needs_staff = false where contact_id = ${contact.id}`;
  });
}

/** Sends every pending reminder for demo numbers now, without waiting for its time. */
export async function simulatorRunReminders(clinic: Clinic, now: Date) {
  const [{ started }] = await asService((tx) => tx`select clock_timestamp() as started`);
  const result = await sendDueReminders(now, channelFor, { clinicId: clinic.id, simulatorForceAll: true });
  const rows = await asService((tx) => tx`
    select c.phone, m.body from messages m join contacts c on c.id = m.contact_id
    where m.clinic_id = ${clinic.id} and m.direction = 'out' and m.type = 'template' and c.is_simulator
      and m.created_at >= ${started}
    order by m.created_at`);
  return { ...result, outbounds: rows.map((r) => ({ phone: r.phone as string, out: r.body as Outbound })) };
}
