import { describe, it, expect } from "vitest";
import { formatSlot, formatSlotParts, formatDay, localDate } from "@/lib/time";

describe("time formatting", () => {
  it("formats a slot like 'Tue 5 Jan, 2:30 pm' in clinic time", () => {
    expect(formatSlot(new Date("2027-01-05T14:30:00Z"), "Europe/London")).toBe("Tue 5 Jan, 2:30 pm");
  });

  it("uses summer time in London", () => {
    expect(formatSlot(new Date("2027-06-01T08:00:00Z"), "Europe/London")).toBe("Tue 1 Jun, 9:00 am");
  });

  it("splits a slot into day and time for template params", () => {
    expect(formatSlotParts(new Date("2027-01-05T14:30:00Z"), "Europe/London")).toEqual({ day: "Tue 5 Jan", time: "2:30 pm" });
  });

  it("labels today and tomorrow", () => {
    const now = new Date("2027-01-04T08:00:00Z");
    expect(formatDay("2027-01-04", "Europe/London", now)).toBe("Today");
    expect(formatDay("2027-01-05", "Europe/London", now)).toBe("Tomorrow");
    expect(formatDay("2027-01-07", "Europe/London", now)).toBe("Thu 7 Jan");
  });

  it("gives the local calendar date", () => {
    expect(localDate(new Date("2027-01-04T23:30:00Z"), "Africa/Johannesburg")).toBe("2027-01-05");
  });
});
