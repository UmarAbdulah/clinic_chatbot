import { describe, expect, it } from "vitest";
import { lane, ordinal, preference, waited } from "@/lib/dashboard/waitlist-view";

describe("waitlist view", () => {
  it("says where each person is in the race, in words", () => {
    expect(lane("open", { sent: true, response: null })).toEqual({ state: "waiting", label: "Waiting for reply" });
    expect(lane("open", { sent: false, response: null })).toEqual({ state: "unsent", label: "Message not sent" });
    expect(lane("claimed", { sent: true, response: "yes" })).toEqual({ state: "won", label: "Said YES first" });
    expect(lane("claimed", { sent: true, response: "late" })).toEqual({ state: "late", label: "Replied too late" });
    expect(lane("claimed", { sent: true, response: null })).toEqual({ state: "quiet", label: "No reply" });
    expect(lane("expired", { sent: true, response: null })).toEqual({ state: "quiet", label: "No reply" });
  });

  it("counts waiting in whole days on the clinic's calendar", () => {
    const now = new Date("2026-03-10T09:00:00Z");
    expect(waited(new Date("2026-03-10T08:00:00Z"), "Europe/London", now)).toBe("Joined today");
    expect(waited(new Date("2026-03-09T23:00:00Z"), "Europe/London", now)).toBe("Waiting 1 day");
    // 23:30 UTC in summer is already the next day in London
    expect(waited(new Date("2026-07-09T23:30:00Z"), "Europe/London", new Date("2026-07-10T09:00:00Z"))).toBe("Joined today");
    expect(waited(new Date("2026-03-04T10:00:00Z"), "Europe/London", now)).toBe("Waiting 6 days");
  });

  it("names what each person is waiting for", () => {
    expect(preference("Dr Anita Sharma", null)).toBe("Dr Anita Sharma");
    expect(preference(null, "Physiotherapy")).toBe("Any Physiotherapy");
    expect(preference(null, null)).toBe("Any doctor");
  });

  it("numbers the line", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });
});
