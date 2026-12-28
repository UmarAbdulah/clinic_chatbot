"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";

export async function removeFromWaitlist(slug: string, entryId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, clinic } = await requireClinicMember(slug);
  if (!z.uuid().safeParse(entryId).success) return { ok: false, error: "Not on the waitlist" };
  const res = await asUser(user.id, (tx) => tx`update waitlist_entries set status = 'cancelled'
    where id = ${entryId} and clinic_id = ${clinic.id} and status = 'waiting'`);
  revalidatePath(`/c/${slug}`, "layout");
  return res.count ? { ok: true } : { ok: false, error: "Not on the waitlist" };
}
