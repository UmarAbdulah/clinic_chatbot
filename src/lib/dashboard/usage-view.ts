/** What the Usage page shows beyond the cost: when messages went out and how far they got. */
import type { Tx } from "../db";

/** One calendar month (clinic time) of WhatsApp messages. Simulator messages never count. */
export async function monthActivity(tx: Tx, clinicId: string, month: string) {
  const first = `${month}-01`;
  const rows = await tx`
    select extract(day from m.created_at at time zone c.timezone)::int as day, coalesce(m.status, 'sent') as status, count(*)::int as n
    from messages m join clinics c on c.id = m.clinic_id
    where m.clinic_id = ${clinicId} and m.direction = 'out' and m.channel = 'whatsapp'
      and m.created_at >= (${first}::date::timestamp at time zone c.timezone)
      and m.created_at < ((${first}::date + interval '1 month') at time zone c.timezone)
    group by 1, 2`;
  const [year, number] = month.split("-").map(Number);
  const days = Array<number>(new Date(Date.UTC(year, number, 0)).getUTCDate()).fill(0);
  const total = { sent: 0, delivered: 0, read: 0, failed: 0 };
  for (const r of rows) {
    if (r.status === "failed") total.failed += r.n;
    else total.sent += r.n;
    if (r.status === "delivered" || r.status === "read") total.delivered += r.n;
    if (r.status === "read") total.read += r.n;
    days[r.day - 1] += r.n;
  }
  // A failed message never left, so it is not part of a busy day.
  for (const r of rows) if (r.status === "failed") days[r.day - 1] -= r.n;
  return { days, ...total };
}

/**
 * A smooth line through the daily counts, from the waterline at `height`.
 * Flat control points mean it can never overshoot; the scale never goes below 10, so one message stays a ripple.
 */
export function wave(values: number[], width: number, height: number) {
  const top = Math.max(10, ...values);
  const x = (i: number) => +((i / Math.max(1, values.length - 1)) * width).toFixed(1);
  const y = (v: number) => +(height - (v / top) * height).toFixed(1);
  return values.map((v, i) => {
    if (i === 0) return `M0 ${y(v)}`;
    const middle = +((x(i - 1) + x(i)) / 2).toFixed(1);
    return `C${middle} ${y(values[i - 1])} ${middle} ${y(v)} ${x(i)} ${y(v)}`;
  }).join("");
}
