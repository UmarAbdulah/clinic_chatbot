import type { BotCtx } from "../context";
import type { Outbound } from "../types";
import { mainMenu, text } from "../ui";

export function showMenu(ctx: BotCtx): Outbound[] {
  ctx.state = { step: "idle" };
  return [mainMenu(ctx.clinic.name)];
}

export function fallback(ctx: BotCtx): Outbound[] {
  ctx.state = { step: "idle" };
  return [text("Please choose an option below."), mainMenu(ctx.clinic.name)];
}
