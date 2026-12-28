import type { Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import type { PendingSend } from "../booking";
import { upsertContactOnInbound } from "../repo/contacts";
import { getConversation, saveState, touchInbound } from "../repo/conversations";
import type { BotCtx } from "./context";
import { parseId, type Inbound, type Outbound, type ParsedId } from "./types";
import { fallback, showMenu } from "./flows/menu";
import * as booking from "./flows/booking";

export type InboundCtx = {
  clinic: Clinic;
  phone: string;
  displayName?: string;
  channel: "whatsapp" | "simulator";
  now: Date;
};

/** Extra reply handlers plugged in by later flows (appointments, waitlist). Return null to fall through. */
type ReplyHandler = (ctx: BotCtx, id: ParsedId) => Promise<Outbound[] | null>;
type TextHandler = (ctx: BotCtx, text: string) => Promise<Outbound[] | null>;
const replyHandlers: ReplyHandler[] = [];
const textHandlers: TextHandler[] = [];
export const registerReplyHandler = (h: ReplyHandler) => void replyHandlers.push(h);
export const registerTextHandler = (h: TextHandler) => void textHandlers.push(h);

const GREETINGS = new Set(["hi", "hello", "hey", "menu", "hiya", "good morning", "good afternoon", "good evening"]);

async function onReply(ctx: BotCtx, id: ParsedId): Promise<Outbound[]> {
  for (const h of replyHandlers) {
    const out = await h(ctx, id);
    if (out) return out;
  }
  switch (id.type) {
    case "menu":
      if (id.item === "book") return booking.startBooking(ctx);
      return fallback(ctx);
    case "patient": return booking.onPatient(ctx, id.patientId);
    case "newPatient": return booking.onNewPatient(ctx);
    case "relation": return booking.onRelation(ctx, id.relation);
    case "doctor": return booking.onDoctor(ctx, id.choice);
    case "doctorPage": return booking.doctorStep(ctx, id.page);
    case "specialty": return booking.onSpecialty(ctx, id.specialty);
    case "specialtyPage": return booking.specialtyStep(ctx, id.page);
    case "day": return booking.onDay(ctx, id.date);
    case "moreTimes": return booking.onMoreTimes(ctx, id.after);
    case "time": return booking.onTime(ctx, id.doctorId, id.at);
    case "back": return showMenu(ctx);
    default: return fallback(ctx);
  }
}

async function onText(ctx: BotCtx, raw: string): Promise<Outbound[]> {
  for (const h of textHandlers) {
    const out = await h(ctx, raw);
    if (out) return out;
  }
  const t = raw.trim().toLowerCase().replace(/[!.?]+$/, "");
  if (GREETINGS.has(t)) return showMenu(ctx);
  if (ctx.state.step === "ask_name" || ctx.state.step === "ask_other_name") return booking.onNameText(ctx, raw);
  return fallback(ctx);
}

/** Handles one inbound message and returns the replies to send to the same contact. */
export async function handleInbound(tx: Tx, c: InboundCtx, msg: Inbound): Promise<Outbound[]> {
  const r = await handleInboundWithPending(tx, c, msg);
  return r.replies;
}

/** Same as handleInbound, plus messages for other contacts to send after commit. */
export async function handleInboundWithPending(
  tx: Tx, c: InboundCtx, msg: Inbound,
): Promise<{ replies: Outbound[]; pending: PendingSend[]; contactId: string }> {
  const contact = await upsertContactOnInbound(tx, c.clinic.id, c.phone, c.displayName, c.channel === "simulator", c.now);
  const conv = await getConversation(tx, c.clinic.id, contact.id);
  await touchInbound(tx, conv.id, c.now);
  const ctx: BotCtx = {
    tx, clinic: c.clinic, contact, conv, state: { ...conv.state }, now: c.now, channel: c.channel, pending: [],
  };
  let replies: Outbound[];
  if (conv.needs_staff && !isAlwaysAllowed(msg)) {
    replies = [];
  } else {
    replies = msg.kind === "reply" ? await onReply(ctx, parseId(msg.id)) : await onText(ctx, msg.text);
    await saveState(tx, conv.id, ctx.state);
  }
  return { replies, pending: ctx.pending, contactId: contact.id };
}

/** STOP/START must work even while reception is handling the chat. */
function isAlwaysAllowed(msg: Inbound): boolean {
  return msg.kind === "text" && ["stop", "unsubscribe", "start"].includes(msg.text.trim().toLowerCase());
}
