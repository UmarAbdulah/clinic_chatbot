import { describe, expect, it } from "vitest";
import { buildTimeline, dayRange, doctorStatus, firstName, followUps, freeStretches, greeting, labelRows, preview } from "@/lib/dashboard/today-view";

describe("greeting", () => {
  it("follows the clinic's time of day", () => {
    expect([greeting(6), greeting(12), greeting(19)]).toEqual(["Good morning", "Good afternoon", "Good evening"]);
  });
});

describe("firstName", () => {
  it("uses a name that is clearly in the email, and nothing for role addresses", () => {
    expect(firstName("sara.khan@x.test")).toBe("Sara");
    for (const email of ["owner@x.test", "staff@x.test", "admin@x.test", "reception1@x.test", "jd@x.test"]) expect(firstName(email)).toBeNull();
  });
});

describe("buildTimeline", () => {
  const at = (t: string) => `2026-01-05T${t}:00.000Z`;
  const appt = (t: string, id = t) => ({ id, at: at(t) });

  it("groups free times into one opening between bookings, naming each time once", () => {
    const free = [["a", "09:00"], ["b", "09:00"], ["a", "09:15"], ["a", "10:00"]].map(([doctorId, t]) => ({ doctorId, at: at(t) }));
    expect(buildTimeline([appt("09:30")], free)).toEqual([
      { kind: "open", slots: [{ doctorId: "a", at: at("09:00") }, { doctorId: "a", at: at("09:15") }] },
      { kind: "appointment", appointment: appt("09:30") },
      { kind: "open", slots: [{ doctorId: "a", at: at("10:00") }] },
    ]);
  });

  it("puts a booking before a free time at the same moment", () => {
    expect(buildTimeline([appt("09:00")], [{ doctorId: "b", at: at("09:00") }]).map((i) => i.kind)).toEqual(["appointment", "open"]);
  });
});

describe("doctorStatus", () => {
  const hours = [{ start: "09:00", end: "17:00" }];
  const base = { hours, timeOffNow: false, clock: "10:00", freeToday: 3 };
  it("says what reception can tell a caller", () => {
    expect(doctorStatus(base)).toBe("available");
    expect(doctorStatus({ ...base, clock: "08:00" })).toBe("later");
    expect(doctorStatus({ ...base, freeToday: 0 })).toBe("full");
    expect(doctorStatus({ ...base, clock: "17:30", freeToday: 0 })).toBe("finished");
    expect(doctorStatus({ ...base, timeOffNow: true })).toBe("time-off");
    expect(doctorStatus({ ...base, hours: [] })).toBe("off");
  });
});

describe("preview", () => {
  it("shows what the patient wrote, or what their tap meant", () => {
    expect(preview({ kind: "text", text: "Can I bring my records?" })).toBe("Can I bring my records?");
    expect(preview({ kind: "reply", id: "menu:staff" })).toBe("Asked to talk to reception");
    expect(preview({ kind: "reply", id: "back" })).toBe("Tapped a button");
    expect(preview(null)).toBe("Message removed");
  });
});

describe("timeline geometry", () => {
  it("spans whole hours around the doctors' hours and any booking outside them", () => {
    expect(dayRange([{ from: 570, to: 990 }], [])).toEqual({ start: 540, end: 1020 });
    expect(dayRange([{ from: 540, to: 1020 }], [{ from: 1380, to: 1395 }])).toEqual({ start: 540, end: 1440 });
    expect(dayRange([], [])).toEqual({ start: 540, end: 1020 });
  });

  it("joins neighbouring free times into stretches", () => {
    expect(freeStretches([540, 555, 600], 15)).toEqual([{ from: 540, to: 570 }, { from: 600, to: 615 }]);
  });

  it("moves a name to a second line when it would overlap, and drops it when both are full", () => {
    expect(labelRows([50, 70, 90, 200], 80)).toEqual([0, 1, null, 0]);
  });
});

describe("followUps", () => {
  const a = (id: string, status: string, from: number) => ({ id, status, from, to: from + 15 });
  const day = [a("late", "booked", 540), a("seen", "completed", 555), a("gone", "cancelled", 570), a("here", "booked", 595), a("unsure", "booked", 630), a("sure", "confirmed", 615)];
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it("lists who to phone, what is left to mark and who is due next", () => {
    const f = followUps(day, 600);
    expect(ids(f.unconfirmed)).toEqual(["unsure"]);
    expect(ids(f.unmarked)).toEqual(["late"]);
    expect(f.next?.id).toBe("sure");
  });

  it("has no next patient once the last one is due", () => {
    expect(followUps(day, 700).next).toBeNull();
  });
});
