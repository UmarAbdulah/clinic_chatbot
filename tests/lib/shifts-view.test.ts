import { describe, expect, it } from "vitest";
import { isIn, length, minutes, setDays, short, sky } from "@/lib/dashboard/shifts-view";

const mon = { weekday: 1, start: "09:00", end: "13:00" };
const monPm = { weekday: 1, start: "14:00", end: "17:30" };
const tue = { weekday: 2, start: "10:00", end: "12:00" };

describe("shifts view", () => {
  it("adds up shift time and writes it plainly", () => {
    expect(minutes([mon, monPm, tue])).toBe(570);
    expect(length(570)).toBe("9h 30m");
    expect(length(480)).toBe("8h");
    expect(length(45)).toBe("45m");
    expect(length(0)).toBe("0h");
  });

  it("replaces the chosen days and leaves the others alone", () => {
    expect(setDays([mon, monPm, tue], [2, 3], [{ start: "08:00", end: "09:00" }])).toEqual([
      mon, monPm,
      { weekday: 2, start: "08:00", end: "09:00" },
      { weekday: 3, start: "08:00", end: "09:00" },
    ]);
    expect(setDays([mon, tue], [1], [])).toEqual([tue]);
  });

  it("knows who is in at this minute", () => {
    expect(isIn([mon, monPm], 1, 9 * 60)).toBe(true);
    expect(isIn([mon, monPm], 1, 13 * 60)).toBe(false); // the shift has just ended
    expect(isIn([mon, monPm], 1, 16 * 60)).toBe(true);
    expect(isIn([mon], 2, 10 * 60)).toBe(false);
  });

  it("paints the sky for the time of day", () => {
    expect(sky(8 * 60)).toMatchObject({ phase: "morning", body: "sun" });
    expect(sky(13 * 60)).toMatchObject({ phase: "day", body: "sun", across: 0.5 });
    expect(sky(18 * 60)).toMatchObject({ phase: "evening", body: "sun" });
    expect(sky(23 * 60)).toMatchObject({ phase: "night", body: "moon" });
    expect(sky(1 * 60)).toMatchObject({ phase: "night", body: "moon", across: 0.5 });
  });

  it("shortens times to fit a window", () => {
    expect(short("09:00")).toBe("9");
    expect(short("13:30")).toBe("13:30");
    expect(short("00:00")).toBe("0");
  });
});
