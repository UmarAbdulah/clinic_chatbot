import "../wire";
import type { Tx } from "../db";
import type { Clinic } from "../repo/clinics";
import type { PendingSend } from "../booking";
import { upsertContactOnInbound } from "../repo/contacts";
import { getConversation, saveState, touchInbound } from "../repo/conversations";
import type { BotCtx } from "./context";
import { parseId, type Inbound, type Outbound, type ParsedId } from "./types";
import { fallback, showMenu } from "./flows/menu";
import * as booking from "./flows/booking";
import * as appts from "./flows/appointments";
import * as info from "./flows/info";
import { keyword } from "./flows/keywords";
import * as wl from "./flows/waitlist";

export type InboundCtx = {
  clinic: Clinic;
  phone: string;
  displayName?: string;
  channel: "whatsapp" | "simulator";
  now: Date;
};

async function onReply(ctx: BotCtx, id: ParsedId): Promise<Outbound[]> {
  switch (id.type) {
    case "menu":
      if (id.item === "book") return booking.startBooking(ctx);
      if (id.item === "mine") return appts.myAppointments(ctx);
      if (id.item === "info") return info.clinicInfo(ctx);
      return info.talkToReception(ctx);
    case "appt": return appts.showAppointment(ctx, id.id);
    case "apptCancel": return appts.cancel(ctx, id.id);
    case "apptResched": return appts.reschedule(ctx, id.id);
    case "reminder":
      if (id.action === "confirm") return appts.confirm(ctx, id.id);
      if (id.action === "cancel") return appts.cancel(ctx, id.id);
      return appts.reschedule(ctx, id.id);
    case "patient": return booking.onPatient(ctx, id.patientId);
    case "newPatient": return booking.onNewPatient(ctx);
    case "relation": return booking.onRelation(ctx, id.relation);
    case "doctor": return booking.onDoctor(ctx, id.choice);
    case "doctorPage": return booking.doctorStep(ctx, id.page);
    case "specialty": return booking.onSpecialty(ctx, id.specialty);
    case "specialtyPage": return booking.specialtyStep(ctx, id.page);
    case "day": return booking.onDay(ctx, id.date);
    case "moreTimes": return booking.onMoreTimes(ctx, id.after);
    case "time": return booking.onTime(ctx, id.doctorId, id.at, !!id.resched);
    case "waitlistJoin": return wl.onJoinWaitlist(ctx);
    case "offerYes": return wl.onOfferYes(ctx, id.offerId);
    case "back": return showMenu(ctx);
    default: return fallback(ctx);
  }
}

async function onText(ctx: BotCtx, raw: string): Promise<Outbound[]> {
  const kw = await keyword(ctx, raw);
  if (kw) return kw;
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

/**
 * Some things must work even while reception is handling the chat: STOP/START, reminder buttons,
 * cancelling, and claiming a waitlist slot (otherwise the patient silently loses it).
 */
function isAlwaysAllowed(msg: Inbound): boolean {
  if (msg.kind === "text") return ["stop", "unsubscribe", "start"].includes(msg.text.trim().toLowerCase());
  const t = parseId(msg.id).type;
  return t === "reminder" || t === "offerYes" || t === "apptCancel";
}
