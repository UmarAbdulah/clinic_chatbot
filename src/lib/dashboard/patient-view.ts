/** Pure helpers for the Patients pages. */

/** Splits text so the typed part can be marked. Numbers match across spaces and a leading zero. */
export function highlight(text: string, term: string): { text: string; hit: boolean }[] {
  const t = term.trim();
  const digits = /^[\d\s()+-]+$/.test(t) && /^\+\d+$/.test(text) ? t.replace(/\D/g, "").replace(/^0+/, "") : "";
  const find = digits || t.toLowerCase();
  const at = find ? text.toLowerCase().indexOf(find) : -1;
  if (at < 0) return [{ text, hit: false }];
  return [
    { text: text.slice(0, at), hit: false },
    { text: text.slice(at, at + find.length), hit: true },
    { text: text.slice(at + find.length), hit: false },
  ].filter((p) => p.text);
}

/** What a patient's history says: what is coming, when they were last seen, and how visits ended. */
export function story<V extends { at: string; status: string }>(visits: V[], now: Date) {
  const order = [...visits].sort((a, b) => a.at.localeCompare(b.at));
  const from = now.toISOString();
  const count = (status: string) => order.filter((v) => v.status === status).length;
  return {
    next: order.find((v) => v.at >= from && (v.status === "booked" || v.status === "confirmed")) ?? null,
    lastSeen: order.findLast((v) => v.status === "completed") ?? null,
    counts: { completed: count("completed"), cancelled: count("cancelled"), no_show: count("no_show") },
  };
}

/** A label for a long silence between two visits. */
export const gapLabel = (days: number) => (days < 45 ? null : `${Math.round(days / 30.4)} months apart`);
