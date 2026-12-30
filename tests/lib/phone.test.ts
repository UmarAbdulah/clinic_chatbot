import { describe, it, expect } from "vitest";
import { normalisePhone } from "@/lib/phone";

describe("normalisePhone", () => {
  it.each([
    ["07700 900123", "+447700900123"],
    ["+44 (7700) 900-123", "+447700900123"],
    ["0033 6 12 34 56 78", "+33612345678"],
    ["447700900123", "+447700900123"],
    ["+44 (0)7700 900123", "+447700900123"],
    ["7700900123", "+447700900123"],
  ] as const)("%s → %s", (raw, out) => {
    expect(normalisePhone(raw)).toBe(out);
  });

  it.each(["", "hello", "12345", "+1", "07700 900123 ext 4"])("rejects %j", (raw) => {
    expect(normalisePhone(raw)).toBeNull();
  });
});
