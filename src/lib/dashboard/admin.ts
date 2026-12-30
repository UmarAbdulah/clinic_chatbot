import type { Tx } from "../db";
import { priceUsage, type MessageCount } from "../cost";
import { localDate } from "../time";

/** One row per clinic for the FloeAI overview: this month's messages, estimated Meta cost and appointments. */
export async function clinicOverview(tx: Tx, now: Date) {
  const clinics = await tx`select id, name, slug, country, timezone, channel_mode, active, wa_token_invalid from clinics order by name`;
  const rows = [];
  for (const c of clinics) {
    const month = localDate(now, c.timezone).slice(0, 7);
    const first = `${month}-01`;
    // An admin cannot read messages or appointments, only these totals.
    const counts = await tx<MessageCount[]>`select category, total, billable from admin_message_counts(${c.id}, ${first}::date)`;
    const usage = await priceUsage(tx, c.id, month, counts);
    const [a] = await tx`select admin_appointment_count(${c.id}, ${first}::date) as n`;
    rows.push({
      id: c.id as string, name: c.name as string, slug: c.slug as string, country: c.country as string,
      channelMode: c.channel_mode as string, active: c.active as boolean, tokenInvalid: c.wa_token_invalid as boolean,
      messages: usage.byCategory.service + usage.byCategory.utility + usage.byCategory.marketing,
      estimatedUsd: usage.estimatedUsd,
      appointments: a.n as number,
    });
  }
  return rows;
}
