import type { Tx } from "./db";

export type Category = "service" | "utility" | "marketing";
export type Usage = {
  byCategory: Record<Category, number>;
  freeServiceUsed: number;
  estimatedUsd: number;
};

export const FREE_SERVICE_PER_MONTH = 1000;

/**
 * Delivered WhatsApp messages in one calendar month (clinic time) and what Meta is likely to charge.
 * Simulator messages never count.
 */
export async function monthlyUsage(tx: Tx, clinicId: string, month: string): Promise<Usage> {
  const first = `${month}-01`;
  const rows = await tx<MessageCount[]>`
    select m.pricing_category as category, count(*)::int as total,
      (count(*) filter (where m.billable))::int as billable
    from messages m join clinics c on c.id = m.clinic_id
    where m.clinic_id = ${clinicId} and m.direction = 'out' and m.channel = 'whatsapp'
      and m.status in ('delivered', 'read') and m.pricing_category is not null
      and m.created_at >= (${first}::date::timestamp at time zone c.timezone)
      and m.created_at < ((${first}::date + interval '1 month') at time zone c.timezone)
    group by 1`;
  return priceUsage(tx, clinicId, month, rows);
}

export type MessageCount = { category: string; total: number; billable: number };

/** Prices one month's message counts at the rates in force on its first day. */
export async function priceUsage(tx: Tx, clinicId: string, month: string, rows: readonly MessageCount[]): Promise<Usage> {
  const first = `${month}-01`;
  const rates = await tx`
    select distinct on (r.category) r.category, r.usd_per_message::float8 as usd
    from message_rates r join clinics c on c.country = r.country
    where c.id = ${clinicId} and r.effective_from <= ${first}::date
    order by r.category, r.effective_from desc`;
  const rate = (c: Category) => (rates.find((r) => r.category === c)?.usd as number | undefined) ?? 0;

  const byCategory: Record<Category, number> = { service: 0, utility: 0, marketing: 0 };
  let freeServiceUsed = 0;
  let usd = 0;
  for (const r of rows) {
    const category = r.category as Category;
    if (!(category in byCategory) || (category !== "service" && r.billable === 0)) continue;
    // Meta may or may not already mark the free ones unbillable; never subtract the allowance twice.
    let chargeable = r.billable as number;
    if (category === "service") {
      freeServiceUsed = Math.min(r.total, FREE_SERVICE_PER_MONTH);
      chargeable = Math.min(chargeable, Math.max(0, r.total - FREE_SERVICE_PER_MONTH));
    }
    byCategory[category] = category === "service" ? r.total : r.billable;
    usd += chargeable * rate(category);
  }
  return { byCategory, freeServiceUsed, estimatedUsd: Math.round(usd * 100) / 100 };
}
