import { describe, expect, it } from "vitest";
import { infoText } from "@/lib/bot/info-text";

describe("the Clinic info message", () => {
  it("lists what has been filled in, in the order patients see it", () => {
    expect(infoText("Sunrise", { address: "1 High Street", opening_hours: "Mon–Fri", phone: "0207", parking: "", fees: "£50", website: "s.test" }))
      .toBe("Sunrise\nAddress: 1 High Street\nOpening hours: Mon–Fri\nPhone: 0207\nFees: £50\nWebsite: s.test");
  });

  it("is just the name when nothing else is set", () => {
    expect(infoText("Sunrise", {})).toBe("Sunrise");
  });
});
