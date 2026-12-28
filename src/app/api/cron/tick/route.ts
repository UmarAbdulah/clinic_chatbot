import "@/lib/wire";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { sendDueReminders } from "@/lib/reminders";
import { expireOffers } from "@/lib/waitlist";
import { purgeOldMessages } from "@/lib/privacy";
import { channelFor } from "@/lib/channels/deliver";

function authorised(request: Request): boolean {
  const given = Buffer.from(request.headers.get("x-cron-secret") ?? "");
  const expected = Buffer.from(env().CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called every 5 minutes by Supabase pg_cron (see supabase/cron.sql). Safe to call more often. */
async function tick(request: Request) {
  if (!authorised(request)) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const reminders = await sendDueReminders(now, channelFor);
  const offersExpired = await expireOffers(now);
  const purged = await purgeOldMessages(now);
  return Response.json({ reminders, offersExpired, purged });
}

export const POST = tick;
export const GET = tick;
