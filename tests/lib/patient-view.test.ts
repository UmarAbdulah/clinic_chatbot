import { describe, expect, it } from "vitest";
import { gapLabel, highlight, story } from "@/lib/dashboard/patient-view";

describe("highlight", () => {
  const marked = (text: string, term: string) => highlight(text, term).filter((p) => p.hit).map((p) => p.text);

  it("marks the part of a name that was typed, whatever the case", () => {
    expect(marked("Sara Khan", "kha")).toEqual(["Kha"]);
    expect(highlight("Sara Khan", "kha").map((p) => p.text).join("")).toBe("Sara Khan");
  });

  it("marks digits in a number typed with spaces or a leading zero", () => {
    expect(marked("+447700900123", "07700 900")).toEqual(["7700900"]);
    expect(marked("+447700900123", "0123")).toEqual(["123"]);
  });

  it("marks nothing for an empty or absent term", () => {
    expect(marked("Sara", "")).toEqual([]);
    expect(marked("Sara", "zz")).toEqual([]);
  });
});

describe("story", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const a = (id: string, at: string, status: string) => ({ id, at, status });
  const visits = [a("later", "2026-07-01T09:00:00Z", "booked"), a("soon", "2026-06-18T09:00:00Z", "confirmed"), a("off", "2026-06-16T09:00:00Z", "cancelled"),
    a("seen", "2026-05-01T09:00:00Z", "completed"), a("missed", "2026-03-01T09:00:00Z", "no_show")];

  it("finds the next visit and the last one attended, and counts outcomes", () => {
    const s = story(visits, now);
    expect(s.next?.id).toBe("soon");
    expect(s.lastSeen?.id).toBe("seen");
    expect(s.counts).toEqual({ completed: 1, cancelled: 1, no_show: 1 });
  });

  it("is empty for someone with no visits", () => {
    expect(story([], now)).toEqual({ next: null, lastSeen: null, counts: { completed: 0, cancelled: 0, no_show: 0 } });
  });
});

describe("gapLabel", () => {
  it("names only the long silences", () => {
    expect([gapLabel(10), gapLabel(63), gapLabel(400)]).toEqual([null, "2 months apart", "13 months apart"]);
  });
});
