import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { asUser } from "./db";
import type { Clinic } from "./repo/clinics";
import { createClient } from "./supabase/server";

export type User = { id: string; email: string };
export type Membership = { user: User; clinic: Clinic };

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

export const isPlatformAdmin = cache(async (userId: string): Promise<boolean> =>
  asUser(userId, async (tx) => {
    const [r] = await tx`select is_platform_admin() as ok`;
    return r.ok as boolean;
  }));

/**
 * The clinic, if this user belongs to its team; null otherwise. Everyone at a clinic has the same access.
 * FloeAI admins never count: the database's is_clinic_member refuses them.
 */
export async function findMembership(user: User, slug: string): Promise<Membership | null> {
  return asUser(user.id, async (tx) => {
    const [row] = await tx<(Clinic & { member: boolean })[]>`
      select *, is_clinic_member(id) as member from clinics where slug = ${slug}`;
    if (!row?.member) return null;
    const clinic: Clinic & { member?: boolean } = { ...row };
    delete clinic.member;
    return { user, clinic };
  });
}

// Cached for the length of one request: a layout and its page both ask.
export const requireClinicMember = cache(async (slug: string): Promise<Membership> => {
  const membership = await findMembership(await requireUser(), slug);
  if (!membership) notFound();
  return membership;
});

export async function requirePlatformAdmin(): Promise<User> {
  const user = await requireUser();
  if (!(await isPlatformAdmin(user.id))) notFound();
  return user;
}
