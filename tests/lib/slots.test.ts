import { describe, it, expect } from "vitest";
import { formatInTimeZone } from "date-fns-tz";
import { getFreeSlots, getDaysWithSlots, type SlotInput } from "@/lib/slots";

const LDN = "Europe/London";
const MON = "2027-01-04"; // a Monday
const base: SlotInput = {
  date: MON,
  tz: LDN,
  hours: [{ weekday: 1, start: "09:00", end: "10:00" }],
  timeOff: [],
  booked: [],
  slotMinutes: 15,
  now: new Date("2027-01-04T08:00:00Z"),
  horizonDays: 14,
};
const local = (slots: Date[], tz = LDN) => slots.map((d) => formatInTimeZone(d, tz, "HH:mm"));

describe("getFreeSlots", () => {
  it("cuts working hours into slots", () => {
    expect(local(getFreeSlots(base))).toEqual(["09:00", "09:15", "09:30", "09:45"]);
  });

  it("supports split shifts", () => {
    const s = getFreeSlots({ ...base, hours: [...base.hours, { weekday: 1, start: "14:00", end: "15:00" }] });
    expect(s).toHaveLength(8);
  });

  it("removes booked slots", () => {
    expect(local(getFreeSlots({ ...base, booked: [new Date("2027-01-04T09:15:00Z")] }))).toEqual(["09:00", "09:30", "09:45"]);
  });

  it("removes slots overlapping time off", () => {
    const timeOff = [{ start: new Date("2027-01-04T09:20:00Z"), end: new Date("2027-01-04T09:40:00Z") }];
    expect(local(getFreeSlots({ ...base, timeOff }))).toEqual(["09:00", "09:45"]);
  });

  it("keeps a 15 minute buffer from now", () => {
    expect(local(getFreeSlots({ ...base, now: new Date("2027-01-04T09:05:00Z") }))).toEqual(["09:30", "09:45"]);
  });

  it("returns nothing past the booking horizon or on days without hours", () => {
    expect(getFreeSlots({ ...base, date: "2027-01-25", hours: [{ weekday: 1, start: "09:00", end: "10:00" }] })).toEqual([]);
    expect(getFreeSlots({ ...base, date: "2027-01-03" })).toEqual([]); // Sunday
  });

  it("returns nothing for a date in the past", () => {
    expect(getFreeSlots({ ...base, date: "2026-12-28" })).toEqual([]);
  });

  it("handles the UK spring clock change (no 1am hour)", () => {
    const s = getFreeSlots({
      ...base,
      date: "2027-03-28",
      hours: [{ weekday: 0, start: "00:00", end: "04:00" }],
      now: new Date("2027-03-27T00:00:00Z"),
    });
    expect(local(s).some((t) => t.startsWith("01:"))).toBe(false);
    expect(s.map((d) => d.toISOString())).toContain("2027-03-28T02:00:00.000Z"); // 03:00 BST
    expect(new Set(s.map(Number)).size).toBe(s.length);
  });

  it("handles the UK autumn clock change without duplicate instants", () => {
    const s = getFreeSlots({
      ...base,
      date: "2027-10-31",
      hours: [{ weekday: 0, start: "00:00", end: "03:00" }],
      now: new Date("2027-10-30T00:00:00Z"),
    });
    expect(s.length).toBeGreaterThan(0);
    expect(new Set(s.map(Number)).size).toBe(s.length);
    expect(s.every((d, i) => i === 0 || d > s[i - 1])).toBe(true);
  });

  it("uses Johannesburg time for South African clinics", () => {
    const s = getFreeSlots({ ...base, tz: "Africa/Johannesburg", now: new Date("2027-01-04T05:00:00Z") });
    expect(s[0].toISOString()).toBe("2027-01-04T07:00:00.000Z");
  });
});

describe("getDaysWithSlots", () => {
  it("lists upcoming days that have free slots, skipping weekends, up to the limit", () => {
    const { date: _d, ...rest } = base;
    const weekdays = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "10:00" }));
    expect(getDaysWithSlots({ ...rest, hours: weekdays, limit: 7 })).toEqual([
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-11", "2027-01-12",
    ]);
  });

  it("skips today once its slots have passed", () => {
    const { date: _d, ...rest } = base;
    const days = getDaysWithSlots({ ...rest, now: new Date("2027-01-04T12:00:00Z"), limit: 1 });
    expect(days).toEqual(["2027-01-11"]);
  });
});
