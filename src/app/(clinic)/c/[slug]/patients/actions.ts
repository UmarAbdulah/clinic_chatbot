"use server";

import "@/lib/wire";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { deliverPending } from "@/lib/channels/deliver";
import { deletePatient } from "@/lib/privacy";

/** Erases a patient's personal data. Owner only: it cannot be undone. */
export async function deletePatientAction(slug: string, patientId: string): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  const { user, clinic, role } = await requireClinicMember(slug);
  if (role !== "owner") return { ok: false, error: "Only the clinic owner can delete patient data" };
  if (!z.uuid().safeParse(patientId).success) return { ok: false, error: "Patient not found" };
  const pending = await asUser(user.id, async (tx) => {
    const [own] = await tx`select 1 from patients where id = ${patientId} and clinic_id = ${clinic.id} and not deleted`;
    return own ? deletePatient(tx, patientId, user.id, new Date()) : null;
  });
  if (!pending) return { ok: false, error: "Patient not found" };
  await deliverPending(pending);
  revalidatePath(`/c/${slug}`, "layout");
  return { ok: true };
}
