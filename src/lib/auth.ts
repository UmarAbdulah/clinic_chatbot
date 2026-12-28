import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { asUser } from "./db";
import { getClinicBySlug, type Clinic } from "./repo/clinics";
import { createClient } from "./supabase/server";

export type User = { id: string; email: string };
export type Role = "owner" | "staff";
export type Membership = { user: User; clinic: Clinic; role: Role; isAdmin: boolean };

/** The logged-in user, verified with the auth server. */
export const getUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? { id: data.user.id, email: data.user.email ?? "" } : null;
});

export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  return asUser(userId, async (tx) => {
    const [r] = await tx`select is_platform_admin() as ok`;
    return r.ok;
  });
}

/** The clinic and this user's role in it; null if they have no access. FloeAI admins act as owners. */
export async function findMembership(user: User, slug: string): Promise<Membership | null> {
  return asUser(user.id, async (tx) => {
    const clinic = await getClinicBySlug(tx, slug); // RLS hides other clinics
    if (!clinic) return null;
    const [m] = await tx`select role from clinic_members where clinic_id = ${clinic.id} and user_id = ${user.id}`;
    const [a] = await tx`select is_platform_admin() as ok`;
    if (!m && !a.ok) return null;
    return { user, clinic, role: a.ok ? "owner" : (m.role as Role), isAdmin: a.ok };
  });
}

export async function requireClinicMember(slug: string): Promise<Membership> {
  const membership = await findMembership(await requireUser(), slug);
  if (!membership) notFound();
  return membership;
}

export async function requirePlatformAdmin(): Promise<User> {
  const user = await requireUser();
  if (!(await isPlatformAdmin(user.id))) notFound();
  return user;
}
