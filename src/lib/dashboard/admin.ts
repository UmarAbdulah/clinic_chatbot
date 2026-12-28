import type { Tx } from "../db";
import { monthlyUsage } from "../cost";
import { localDate } from "../time";

/** One row per clinic for the FloeAI overview: this month's messages, estimated Meta cost and appointments. */
export async function clinicOverview(tx: Tx, now: Date) {
  const clinics = await tx`select id, name, slug, country, timezone, channel_mode, active, wa_token_invalid from clinics order by name`;
  const rows = [];
  for (const c of clinics) {
    const month = localDate(now, c.timezone).slice(0, 7);
    const usage = await monthlyUsage(tx, c.id, month);
    const first = `${month}-01`;
    const [a] = await tx`select count(*)::int as n from appointments
      where clinic_id = ${c.id} and status <> 'cancelled'
        and starts_at >= (${first}::date::timestamp at time zone ${c.timezone})
        and starts_at < ((${first}::date + interval '1 month') at time zone ${c.timezone})`;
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
