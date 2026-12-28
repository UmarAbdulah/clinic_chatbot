import { z } from "zod";
import { findMembership, getUser } from "@/lib/auth";
import { normalisePhone } from "@/lib/phone";
import {
  RealPatientError, simulatorHistory, simulatorReset, simulatorRunReminders, simulatorSend,
} from "@/lib/simulator";

const inbound = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string().max(1000) }),
  z.object({ kind: z.literal("reply"), id: z.string().max(256) }),
]);
const body = z.union([
  z.object({ slug: z.string(), action: z.literal("run_reminders") }),
  z.object({ slug: z.string(), action: z.literal("reset"), phone: z.string() }),
  z.object({ slug: z.string(), phone: z.string(), inbound }),
]);

const fail = (status: number, error: string) => Response.json({ error }, { status });
const BAD_PHONE = "Enter a phone number, e.g. +44 7700 900123";

async function clinicFor(slug: string) {
  const user = await getUser();
  if (!user) return fail(401, "Please log in again");
  const membership = await findMembership(user, slug);
  return membership ? membership.clinic : fail(404, "Not found");
}

async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RealPatientError) return fail(400, e.message);
    throw e;
  }
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const clinic = await clinicFor(p.get("slug") ?? "");
  if (clinic instanceof Response) return clinic;
  const phone = normalisePhone(p.get("phone") ?? "", clinic.country);
  if (!phone) return fail(400, BAD_PHONE);
  return guard(async () => Response.json({ messages: await simulatorHistory(clinic, phone) }));
}

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid request");
  const req = parsed.data;
  const clinic = await clinicFor(req.slug);
  if (clinic instanceof Response) return clinic;

  if ("action" in req && req.action === "run_reminders") {
    return Response.json(await simulatorRunReminders(clinic, new Date()));
  }
  const phone = normalisePhone((req as { phone: string }).phone, clinic.country);
  if (!phone) return fail(400, BAD_PHONE);
  return guard(async () => {
    if ("action" in req) {
      await simulatorReset(clinic, phone);
      return Response.json({ ok: true });
    }
    return Response.json({ outbounds: await simulatorSend(clinic, phone, req.inbound, new Date()) });
  });
}
