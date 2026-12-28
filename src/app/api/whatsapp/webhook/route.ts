import { env } from "@/lib/env";
import { verifyMetaSignature } from "@/lib/crypto";
import { parseWebhook } from "@/lib/whatsapp/parse";
import { processMessage, processStatus } from "@/lib/whatsapp/process";

/** Meta's one-time webhook verification. */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === env().META_VERIFY_TOKEN) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Incoming messages and delivery receipts for every clinic's number. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), env().META_APP_SECRET)) {
    return new Response("Invalid signature", { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const { messages, statuses } = parseWebhook(body);
  const now = new Date();
  // Errors are logged, not returned: a non-200 makes Meta retry the whole batch.
  for (const m of messages) {
    try {
      await processMessage(m, now);
    } catch (e) {
      console.error("whatsapp webhook: message failed", m.waMessageId, e);
    }
  }
  for (const s of statuses) {
    try {
      await processStatus(s);
    } catch (e) {
      console.error("whatsapp webhook: status failed", s.waMessageId, e);
    }
  }
  return new Response("OK", { status: 200 });
}
