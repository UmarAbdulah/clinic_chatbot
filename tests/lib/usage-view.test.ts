import { beforeEach, describe, expect, it } from "vitest";
import { asService } from "@/lib/db";
import { monthActivity, wave } from "@/lib/dashboard/usage-view";
import { resetDb, makeClinic, makeContact } from "../factories";

beforeEach(resetDb);

describe("monthActivity", () => {
  it("counts a month's WhatsApp messages by day and by how far they got, in the clinic's time", async () => {
    const got = await asService(async (tx) => {
      const clinic = await makeClinic(tx, { country: "ZA", timezone: "Africa/Johannesburg" });
      const contact = await makeContact(tx, clinic.id);
      const add = (status: string, at: string, channel = "whatsapp", direction = "out") =>
        tx`insert into messages (clinic_id, contact_id, direction, channel, type, status, created_at)
          values (${clinic.id}, ${contact.id}, ${direction}, ${channel}, 'text', ${status}, ${at}::timestamptz)`;
      await add("read", "2027-01-05T10:00:00Z");
      await add("delivered", "2027-01-05T11:00:00Z");
      await add("sent", "2027-01-31T23:00:00Z"); // already February in Johannesburg
      await add("failed", "2027-01-20T10:00:00Z");
      await add("read", "2027-01-05T10:00:00Z", "simulator");
      await add("read", "2027-01-05T10:00:00Z", "whatsapp", "in");
      return monthActivity(tx, clinic.id, "2027-01");
    });
    expect(got).toMatchObject({ sent: 2, delivered: 2, read: 1, failed: 1 });
    expect(got.days).toHaveLength(31);
    expect([got.days[4], got.days[19], got.days[30]]).toEqual([2, 0, 0]);
  });
});

describe("wave", () => {
  it("never dips below the waterline, and keeps one message a ripple", () => {
    const path = wave([0, 1, 0], 200, 100);
    expect(path.startsWith("M0 100")).toBe(true);
    // Numbers come in x, y pairs; keep the heights.
    const ys = path.match(/[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 1);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(90);
  });
});
