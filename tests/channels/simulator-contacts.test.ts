import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { asService } from "@/lib/db";
import { deliver } from "@/lib/channels/deliver";
import { whatsappChannel } from "@/lib/channels/whatsapp";
import { upsertContactOnInbound } from "@/lib/repo/contacts";
import { resetDb, makeClinic, makeContact } from "../factories";

describe("simulator contacts", () => {
  beforeEach(resetDb);
  afterEach(() => vi.unstubAllGlobals());

  it("never go out over real WhatsApp, even in a live clinic", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const channel = await asService(async (tx) => {
      const clinic = await makeClinic(tx, { channel_mode: "whatsapp" });
      const contact = await makeContact(tx, clinic.id, { is_simulator: true });
      await deliver(tx, clinic, contact, [{ kind: "text", body: "hello" }], whatsappChannel({ phoneNumberId: "1", token: "t" }));
      const [m] = await tx`select channel from messages`;
      return m.channel;
    });
    expect(channel).toBe("simulator");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("become real contacts once that number messages us on WhatsApp", async () => {
    const after = await asService(async (tx) => {
      const clinic = await makeClinic(tx);
      await upsertContactOnInbound(tx, clinic.id, "+447700900123", undefined, true, new Date());
      return upsertContactOnInbound(tx, clinic.id, "+447700900123", "Sara", false, new Date());
    });
    expect(after.is_simulator).toBe(false);
  });
});
