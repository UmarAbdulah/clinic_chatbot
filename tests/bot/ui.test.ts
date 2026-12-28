import { describe, it, expect } from "vitest";
import { parseId, makeId, type ParsedId } from "@/lib/bot/types";
import { buttons, list, text, mainMenu } from "@/lib/bot/ui";

const U = "3f1c2b9e-1111-4a2b-9c3d-0123456789ab";

describe("reply id scheme", () => {
  const cases: [string, ParsedId][] = [
    ["menu:book", { type: "menu", item: "book" }],
    ["menu:mine", { type: "menu", item: "mine" }],
    ["menu:info", { type: "menu", item: "info" }],
    ["menu:staff", { type: "menu", item: "staff" }],
    [`pat:${U}`, { type: "patient", patientId: U }],
    ["pat:new", { type: "newPatient" }],
    ["rel:child", { type: "relation", relation: "child" }],
    [`doc:${U}`, { type: "doctor", choice: { id: U } }],
    ["doc:any", { type: "doctor", choice: { any: true } }],
    ["doc:any:Dentist", { type: "doctor", choice: { any: true, specialty: "Dentist" } }],
    ["docpage:2", { type: "doctorPage", page: 2 }],
    ["spec:Physio%20%26%20Rehab", { type: "specialty", specialty: "Physio & Rehab" }],
    ["specpage:3", { type: "specialtyPage", page: 3 }],
    ["day:2027-01-05", { type: "day", date: "2027-01-05" }],
    [`time:${U}:1799222400000`, { type: "time", doctorId: U, at: new Date(1799222400000) }],
    ["more:1799222400000", { type: "moreTimes", after: new Date(1799222400000) }],
    ["wl:join", { type: "waitlistJoin" }],
    [`appt:${U}`, { type: "appt", id: U }],
    [`appt:cancel:${U}`, { type: "apptCancel", id: U }],
    [`appt:resched:${U}`, { type: "apptResched", id: U }],
    [`rem:confirm:${U}`, { type: "reminder", action: "confirm", id: U }],
    [`rem:cancel:${U}`, { type: "reminder", action: "cancel", id: U }],
    [`rem:resched:${U}`, { type: "reminder", action: "resched", id: U }],
    [`offer:yes:${U}`, { type: "offerYes", offerId: U }],
    ["back", { type: "back" }],
  ];

  it.each(cases)("round-trips %s", (id, parsed) => {
    expect(parseId(id)).toEqual(parsed);
    expect(makeId(parsed)).toBe(id);
  });

  it.each(["", "nonsense", "pat:not-a-uuid", "day:2027-13-45", "rel:cousin", "time:abc:1", "docpage:x", "menu:hack"])(
    "treats %j as unknown",
    (id) => expect(parseId(id)).toEqual({ type: "unknown" }),
  );
});

describe("WhatsApp-safe builders", () => {
  it("truncates a long doctor name in a list row to 24 characters", () => {
    const out = list("Choose a doctor", "Doctors", [{ id: "doc:any", title: "Dr Alexandria Montgomery-Fitzwilliam" }]);
    if (out.kind !== "list") throw new Error();
    expect(out.rows[0].title.length).toBeLessThanOrEqual(24);
    expect(out.rows[0].title.endsWith("…")).toBe(true);
  });

  it("truncates descriptions to 72 and button text to 20", () => {
    const out = list("x", "A very long button label here", [{ id: "a", title: "t", description: "d".repeat(100) }]);
    if (out.kind !== "list") throw new Error();
    expect(out.rows[0].description!.length).toBe(72);
    expect(out.buttonText.length).toBeLessThanOrEqual(20);
  });

  it("truncates a 30 character button title to 20", () => {
    const out = buttons("x", [{ id: "a", title: "x".repeat(30) }]);
    if (out.kind !== "buttons") throw new Error();
    expect(out.buttons[0].title.length).toBe(20);
  });

  it("refuses more than 3 buttons or 10 rows", () => {
    const b = { id: "a", title: "a" };
    expect(() => buttons("x", [b, b, b, b])).toThrow();
    expect(() => list("x", "Pick", Array.from({ length: 11 }, (_, i) => ({ id: `r${i}`, title: "r" })))).toThrow();
  });

  it("caps message bodies at 1024 characters", () => {
    const out = text("y".repeat(2000));
    if (out.kind !== "text") throw new Error();
    expect(out.body.length).toBe(1024);
  });

  it("main menu has exactly the three options", () => {
    const m = mainMenu("Sunrise Clinic");
    if (m.kind !== "buttons") throw new Error();
    expect(m.buttons).toEqual([
      { id: "menu:book", title: "Book appointment" },
      { id: "menu:mine", title: "My appointments" },
      { id: "menu:info", title: "Clinic info" },
    ]);
    expect(m.body).toContain("Sunrise Clinic");
  });
});
