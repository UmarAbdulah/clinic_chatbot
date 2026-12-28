import { asService } from "@/lib/db";
import { getClinic } from "@/lib/repo/clinics";
import { handleInbound } from "@/lib/bot/engine";
import type { Outbound } from "@/lib/bot/types";

export const NOW = new Date("2027-01-04T08:00:00Z"); // Monday 08:00 London

/** A fake patient phone that talks to the bot. */
export function chat(clinicId: string, phone = "+447700900123", opts: { now?: () => Date; channel?: "whatsapp" | "simulator" } = {}) {
  const send = async (input: string | { reply: string }): Promise<Outbound[]> =>
    asService(async (tx) =>
      handleInbound(
        tx,
        { clinic: await getClinic(tx, clinicId), phone, channel: opts.channel ?? "whatsapp", now: opts.now?.() ?? NOW },
        typeof input === "string" ? { kind: "text", text: input } : { kind: "reply", id: input.reply },
      ),
    );
  return { send, tap: (id: string) => send({ reply: id }) };
}

export const bodies = (outs: Outbound[]) => outs.map((o) => ("body" in o ? o.body : "")).join("\n");
export const lastList = (outs: Outbound[]) => {
  const l = [...outs].reverse().find((o) => o.kind === "list");
  if (!l || l.kind !== "list") throw new Error("no list in " + JSON.stringify(outs));
  return l;
};
export const lastButtons = (outs: Outbound[]) => {
  const b = [...outs].reverse().find((o) => o.kind === "buttons");
  if (!b || b.kind !== "buttons") throw new Error("no buttons in " + JSON.stringify(outs));
  return b;
};
