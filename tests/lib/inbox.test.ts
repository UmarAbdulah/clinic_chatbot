import { describe, expect, it } from "vitest";
import { ago, lastLine, replyWindow } from "@/lib/dashboard/inbox-view";

const now = new Date("2026-06-15T12:00:00Z");
const before = (hours: number) => new Date(now.getTime() - hours * 3600_000);

describe("replyWindow", () => {
  it("says how much of the 24 hours is left", () => {
    expect(replyWindow(before(4.5), now)).toEqual({ fraction: 0.8125, label: "19h 30m left", urgent: false });
    expect(replyWindow(before(23.5), now)).toMatchObject({ label: "30m left", urgent: true });
  });

  it("is closed after a day, or if they never wrote", () => {
    for (const at of [before(24), null]) expect(replyWindow(at, now)).toEqual({ fraction: 0, label: "Reply window closed", urgent: false });
  });
});

describe("ago", () => {
  it("is short", () => {
    expect([ago(before(0), now), ago(before(0.5), now), ago(before(5), now), ago(before(50), now)]).toEqual(["now", "30m", "5h", "2d"]);
  });
});

describe("lastLine", () => {
  it("shows what was said, and by whom", () => {
    expect(lastLine("in", { kind: "text", text: "Hello" })).toBe("Hello");
    expect(lastLine("out", { kind: "text", body: "Hi there" })).toBe("You: Hi there");
    expect(lastLine("in", null)).toBe("Message removed");
  });
});
