import { describe, expect, it } from "vitest";
import { firstFree, layoutDay } from "@/lib/dashboard/calendar-view";

const doctors = [{ id: "a", slotMinutes: 15 }, { id: "b", slotMinutes: 30 }];
const hours = [{ doctorId: "a", from: 540, to: 660 }, { doctorId: "b", from: 540, to: 660 }];
const appt = (id: string, doctorId: string, from: number, status = "booked") => ({ id, doctorId, from, to: from + 30, status });
const free = (doctorId: string, from: number) => ({ doctorId, from, at: `${doctorId}${from}` });

describe("layoutDay", () => {
  const day = layoutDay("2026-01-05", doctors, hours, [appt("x", "a", 540), appt("gone", "a", 600, "cancelled")], [free("a", 615), free("a", 600), free("b", 540)]);

  it("splits each doctor's day into bookings, cancellations and open windows", () => {
    const [a, b] = day.tracks;
    expect(a.booked.map((x) => x.id)).toEqual(["x"]);
    expect(a.cancelled.map((x) => x.id)).toEqual(["gone"]);
    expect(a.windows.map((w) => [w.from, w.to, w.slots.length])).toEqual([[600, 630, 2]]);
    expect(b.windows.map((w) => [w.from, w.to])).toEqual([[540, 570]]);
  });

  it("says how full the day is, not counting cancellations", () => {
    expect(day.filled).toBe(13); // 30 booked minutes of 240 worked
    expect(day.freeMinutes).toBe(60);
  });

  it("is empty, not broken, on a day nobody works", () => {
    expect(layoutDay("2026-01-10", doctors, [], [], []).filled).toBe(0);
  });
});

describe("firstFree", () => {
  const days = [
    layoutDay("2026-01-05", doctors, hours, [], [free("a", 780), free("b", 600)]),
    layoutDay("2026-01-06", doctors, hours, [], [free("a", 540)]),
  ];
  const found = (part: "any" | "morning" | "afternoon") => firstFree(days, part, 2).map((f) => `${f.day} ${f.doctorId} ${f.slot.from}`);

  it("offers the earliest times, for the part of the day the caller asked for", () => {
    expect(found("any")).toEqual(["2026-01-05 b 600", "2026-01-05 a 780"]);
    expect(found("morning")).toEqual(["2026-01-05 b 600", "2026-01-06 a 540"]);
    expect(found("afternoon")).toEqual(["2026-01-05 a 780"]);
  });
});
