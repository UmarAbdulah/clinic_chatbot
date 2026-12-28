import { setNeedsStaff } from "../../repo/conversations";
import type { BotCtx } from "../context";
import type { Outbound } from "../types";
import { list, text } from "../ui";

export function clinicInfo(ctx: BotCtx): Outbound[] {
  const i = ctx.clinic.info ?? {};
  const lines = [
    ctx.clinic.name,
    (i.address ?? ctx.clinic.address) && `Address: ${i.address ?? ctx.clinic.address}`,
    i.opening_hours && `Opening hours: ${i.opening_hours}`,
    (i.phone ?? ctx.clinic.phone) && `Phone: ${i.phone ?? ctx.clinic.phone}`,
    i.parking && `Parking: ${i.parking}`,
    i.fees && `Fees: ${i.fees}`,
    i.website && `Website: ${i.website}`,
  ].filter(Boolean);
  ctx.state = { step: "idle" };
  return [
    list(lines.join("\n"), "Options", [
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
