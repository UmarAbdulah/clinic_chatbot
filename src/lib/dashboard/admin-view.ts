export type Rate = { category: string; usd: number; since: string }; // since: YYYY-MM-DD

/** The price in force today for each kind of message. */
export function currentRates<T extends Rate>(rates: T[], today: string): Record<"service" | "utility" | "marketing", T | null> {
  const now = (category: string) =>
    rates.filter((r) => r.category === category && r.since <= today).sort((a, b) => b.since.localeCompare(a.since))[0] ?? null;
  return { service: now("service"), utility: now("utility"), marketing: now("marketing") };
}

/** How many launch steps are done, counting from the first without a gap. */
export function reached(steps: boolean[]): number {
  const gap = steps.indexOf(false);
  return gap === -1 ? steps.length : gap;
}

/** Where a clinic sits on the radar, in a 100 × 100 box. Live clinics fly closer in. */
export function blip(index: number, total: number, live: boolean): { x: number; y: number } {
  const angle = ((index + 0.5) / Math.max(total, 1)) * 2 * Math.PI - Math.PI / 2;
  const radius = live ? 21 : 37;
  return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
}
