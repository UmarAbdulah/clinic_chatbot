/** Pure helpers for the Conversations page. */
import type { Inbound, Outbound } from "../bot/types";
import { templateText } from "../templates";
import { preview } from "./today-view";

const DAY = 24 * 3600_000;

/** How much of WhatsApp's 24-hour free reply window is left after their last message. */
export function replyWindow(lastInbound: Date | null, now: Date) {
  const left = lastInbound ? DAY - (now.getTime() - lastInbound.getTime()) : 0;
  if (left <= 0) return { fraction: 0, label: "Reply window closed", urgent: false };
  const minutes = Math.floor(left / 60_000);
  const hours = Math.floor(minutes / 60);
  return { fraction: left / DAY, label: `${hours ? `${hours}h ` : ""}${minutes % 60}m left`, urgent: hours < 3 };
}

export function ago(at: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

/** The one line under a name in the chat list. */
export function lastLine(direction: "in" | "out", body: Inbound | Outbound | null) {
  if (!body || direction === "in") return preview(body as Inbound | null);
  const out = body as Outbound;
  return `You: ${out.kind === "template" ? templateText(out.purpose, out.params) : out.body}`;
}
