import { describe, it, expect, beforeEach } from "vitest";
import { asService, type Tx } from "@/lib/db";
import { monthlyUsage } from "@/lib/cost";
import { resetDb, makeClinic, makeContact } from "../factories";

beforeEach(resetDb);

const AT = "2027-01-10T12:00:00Z";

async function setup(tx: Tx, country: "GB" | "ZA") {
  await tx`insert into message_rates (country, category, usd_per_message, effective_from) values
    ('GB','service',0.022,'2026-01-01'), ('GB','utility',0.022,'2026-01-01'),
    ('ZA','service',0.0095,'2026-01-01'), ('ZA','utility',0.0095,'2026-01-01'),
    ('GB','service',9,'2027-02-01'), ('GB','utility',9,'2027-02-01')`;
  const clinic = await makeClinic(tx, { country, timezone: country === "GB" ? "Europe/London" : "Africa/Johannesburg" });
  const contact = await makeContact(tx, clinic.id);
  const add = (n: number, category: string, o: { channel?: string; status?: string; billable?: boolean; at?: string; direction?: string } = {}) =>
    tx`insert into messages (clinic_id, contact_id, direction, channel, type, status, pricing_category, billable, created_at)
      select ${clinic.id}, ${contact.id}, ${o.direction ?? "out"}, ${o.channel ?? "whatsapp"}, 'text', ${o.status ?? "delivered"},
        ${category}, ${o.billable ?? true}, ${o.at ?? AT}::timestamptz from generate_series(1, ${n})`;
  return { clinic, add };
}

describe("monthlyUsage", () => {
  it("charges service messages beyond the free 1,000 and every utility message", async () => {
    const u = await asService(async (tx) => {
      const { clinic, add } = await setup(tx, "GB");
      await add(1200, "service");
      await add(300, "utility", { status: "read" });
      return monthlyUsage(tx, clinic.id, "2027-01");
    });
    expect(u).toEqual({ byCategory: { service: 1200, utility: 300, marketing: 0 }, freeServiceUsed: 1000, estimatedUsd: 11 });
  });

  it("does not take the free allowance twice when Meta already marks free messages unbillable", async () => {
    const u = await asService(async (tx) => {
      const { clinic, add } = await setup(tx, "GB");
      await add(1000, "service", { billable: false });
      await add(100, "service");
      return monthlyUsage(tx, clinic.id, "2027-01");
    });
    expect(u.estimatedUsd).toBe(2.2);
  });

  it("uses the clinic country's rate", async () => {
    const u = await asService(async (tx) => {
      const { clinic, add } = await setup(tx, "ZA");
      await add(1000, "utility");
      return monthlyUsage(tx, clinic.id, "2027-01");
    });
    expect(u.estimatedUsd).toBe(9.5);
  });

  it("ignores simulator, inbound, undelivered, free and other months' messages", async () => {
    const u = await asService(async (tx) => {
      const { clinic, add } = await setup(tx, "GB");
      await add(5, "utility", { channel: "simulator" });
      await add(5, "utility", { direction: "in" });
      await add(5, "utility", { status: "failed" });
      await add(5, "utility", { status: "sent" });
      await add(5, "utility", { billable: false });
      await add(5, "utility", { at: "2026-12-31T23:30:00Z" });
      await add(5, "utility", { at: "2027-02-01T00:30:00Z" });
      return monthlyUsage(tx, clinic.id, "2027-01");
    });
    expect(u).toEqual({ byCategory: { service: 0, utility: 0, marketing: 0 }, freeServiceUsed: 0, estimatedUsd: 0 });
  });

  it("still counts free replies that Meta marks unbillable", async () => {
    const u = await asService(async (tx) => {
      const { clinic, add } = await setup(tx, "GB");
      await add(500, "service", { billable: false });
      return monthlyUsage(tx, clinic.id, "2027-01");
    });
    expect(u).toEqual({ byCategory: { service: 500, utility: 0, marketing: 0 }, freeServiceUsed: 500, estimatedUsd: 0 });
  });
});
