import { describe, it, expect } from "vitest";
import { normalisePhone } from "@/lib/phone";

describe("normalisePhone", () => {
  it.each([
    ["07700 900123", "GB", "+447700900123"],
    ["082 123 4567", "ZA", "+27821234567"],
    ["+44 (7700) 900-123", "GB", "+447700900123"],
    ["0027 82 123 4567", "GB", "+27821234567"],
    ["447700900123", "GB", "+447700900123"],
    ["+44 (0)7700 900123", "GB", "+447700900123"],
    ["7700900123", "GB", "+447700900123"],
  ] as const)("%s (%s) → %s", (raw, country, out) => {
    expect(normalisePhone(raw, country)).toBe(out);
  });

  it.each(["", "hello", "12345", "+1", "07700 900123 ext 4"])("rejects %j", (raw) => {
    expect(normalisePhone(raw, "GB")).toBeNull();
  });
});
