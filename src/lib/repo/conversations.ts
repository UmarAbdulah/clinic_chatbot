import type postgres from "postgres";
import type { Tx } from "../db";
import type { DoctorChoice } from "../booking";

export type BotState = {
  step: "idle" | "ask_name" | "ask_other_name" | "ask_relation" | "pick_patient" | "pick_specialty" | "pick_doctor" | "pick_day" | "pick_time";
  patientId?: string;
  pendingName?: string;
  doctor?: DoctorChoice;
  specialty?: string;
  date?: string;
  reschedulingId?: string;
};

export type Conversation = {
  id: string;
  clinic_id: string;
  contact_id: string;
  state: BotState;
  last_inbound_at: Date | null;
  needs_staff: boolean;
};

export async function getConversation(tx: Tx, clinicId: string, contactId: string): Promise<Conversation> {
  const [c] = await tx<Conversation[]>`
    insert into conversations (clinic_id, contact_id) values (${clinicId}, ${contactId})
    on conflict (clinic_id, contact_id) do update set clinic_id = excluded.clinic_id
    returning *`;
  return c;
}

export async function saveState(tx: Tx, id: string, state: BotState): Promise<void> {
  await tx`update conversations set state = ${tx.json(state as unknown as postgres.JSONValue)}, updated_at = now() where id = ${id}`;
}

export async function touchInbound(tx: Tx, id: string, now: Date): Promise<void> {
  await tx`update conversations set last_inbound_at = ${now}, updated_at = now() where id = ${id}`;
}

export async function setNeedsStaff(tx: Tx, id: string, value: boolean): Promise<void> {
  await tx`update conversations set needs_staff = ${value}, updated_at = now() where id = ${id}`;
}
