import { infoText } from "../info-text";
import { setNeedsStaff } from "../../repo/conversations";
import type { BotCtx } from "../context";
import type { Outbound } from "../types";
import { list, text } from "../ui";

export function clinicInfo(ctx: BotCtx): Outbound[] {
  const i = ctx.clinic.info ?? {};
  ctx.state = { step: "idle" };
  return [
    list(infoText(ctx.clinic.name, { ...i, address: i.address ?? ctx.clinic.address, phone: i.phone ?? ctx.clinic.phone }), "Options", [
      { id: "menu:book", title: "Book appointment" },
      { id: "menu:staff", title: "Talk to reception" },
    ]),
  ];
}

export async function talkToReception(ctx: BotCtx): Promise<Outbound[]> {
  await setNeedsStaff(ctx.tx, ctx.conv.id, true);
  ctx.state = { step: "idle" };
  return [text("Thanks — someone from reception will reply here shortly.")];
}
