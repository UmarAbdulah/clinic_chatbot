import type { Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import type { Contact } from "../repo/contacts";
import type { BotState, Conversation } from "../repo/conversations";
import type { PendingSend } from "../booking";

/** Everything a flow needs while handling one inbound message. Flows mutate `state`; the engine saves it. */
export type BotCtx = {
  tx: Tx;
  clinic: Clinic;
  contact: Contact;
  conv: Conversation;
  state: BotState;
  now: Date;
  channel: "whatsapp" | "simulator";
  /** Messages for other contacts (e.g. waitlist offers) to send after commit. */
  pending: PendingSend[];
};
