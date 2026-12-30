import { describe, expect, it } from "vitest";
import { blip, currentRates, reached } from "@/lib/dashboard/admin-view";

const rate = (category: string, usd: number, since: string) => ({ category, usd, since });

describe("admin view", () => {
  it("picks the price in force today, not an older or a future one", () => {
    const got = currentRates([rate("utility", 0.03, "2030-01-01"), rate("utility", 0.022, "2026-01-01"), rate("utility", 0.01, "2025-01-01"), rate("service", 0.02, "2026-12-30")], "2026-12-30");
    expect(got).toEqual({ service: rate("service", 0.02, "2026-12-30"), utility: rate("utility", 0.022, "2026-01-01"), marketing: null });
  });

  it("moves the rocket only as far as the steps done in order", () => {
    expect(reached([false, false, false, false])).toBe(0);
    expect(reached([true, true, false, false])).toBe(2);
    expect(reached([true, false, true, false])).toBe(1);
    expect(reached([true, true, true, true])).toBe(4);
  });

  it("puts live clinics on the inner ring and keeps every blip inside the radar", () => {
    const at = (p: { x: number; y: number }) => Math.hypot(p.x - 50, p.y - 50);
    expect(at(blip(0, 3, true))).toBeLessThan(at(blip(0, 3, false)));
    for (let i = 0; i < 40; i++) expect(at(blip(i, 40, false))).toBeLessThanOrEqual(45);
  });
});
