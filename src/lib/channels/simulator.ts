import { randomUUID } from "node:crypto";
import type { Channel } from "./types";

/** Sends nothing anywhere: deliver() records the message, and the simulator screen reads it back. */
export const simulatorChannel: Channel = {
  kind: "simulator",
  async send() {
    return { messageId: `sim_${randomUUID()}` };
  },
};
