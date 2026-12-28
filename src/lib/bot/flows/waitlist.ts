import { claimOfferTx, joinWaitlist } from "../../waitlist";
import type { BotCtx } from "../context";
import type { Outbound } from "../types";
import { text } from "../ui";
import { bookedMessage, startBooking } from "./booking";
import { showMenu } from "./menu";

export async function onJoinWaitlist(ctx: BotCtx): Promise<Outbound[]> {
  const { patientId, doctor } = ctx.state;
  if (!patientId || !doctor) return startBooking(ctx);
  await joinWaitlist(ctx.tx, {
    clinicId: ctx.clinic.id,
    patientId,
    doctorId: "id" in doctor ? doctor.id : null,
    specialty: "any" in doctor ? (doctor.specialty ?? null) : null,
    preferredDate: ctx.state.date ?? null,
  });
  ctx.state = { step: "idle" };
  return [text("You're on the waitlist. We'll message you if a time opens up.")];
}

export async function onOfferYes(ctx: BotCtx, offerId: string): Promise<Outbound[]> {
  const r = await claimOfferTx(ctx.tx, offerId, ctx.contact.id, ctx.now);
  ctx.state = { step: "idle" };
  switch (r.status) {
    case "booked":
      return [bookedMessage(ctx, "Booked", r.patientName, r.doctorName, r.startsAt, r.appointmentId)];
    case "already_yours":
      return [text("You're already booked for this time.")];
    case "taken":
      return [text("Sorry, this slot has been taken. You're still on the waitlist.")];
    case "expired":
      return [text("Sorry, this offer has expired.")];
    default:
      return showMenu(ctx);
  }
}
