import type { BotCtx } from "../context";
import type { Outbound } from "../types";
import { text } from "../ui";
import { myAppointments } from "./appointments";
import { showMenu } from "./menu";

const GREETINGS = new Set(["hi", "hello", "hey", "hiya", "menu", "good morning", "good afternoon", "good evening"]);

/** Whole-message keywords that work at any step. Returns null when the text isn't a keyword. */
export async function keyword(ctx: BotCtx, raw: string): Promise<Outbound[] | null> {
  const t = raw.trim().toLowerCase().replace(/[!.?]+$/, "");
  if (t === "stop" || t === "unsubscribe") {
    await ctx.tx`update contacts set opted_out = true, opted_out_at = ${ctx.now} where id = ${ctx.contact.id}`;
    ctx.state = { step: "idle" };
    return [text(`You won't get any more messages from ${ctx.clinic.name}. Reply START to turn them back on.`)];
  }
  if (t === "start") {
    await ctx.tx`update contacts set opted_out = false, opted_out_at = null, wa_consent = true where id = ${ctx.contact.id}`;
    return showMenu(ctx);
  }
  if (t === "cancel") return myAppointments(ctx);
  if (GREETINGS.has(t)) return showMenu(ctx);
  return null;
}
