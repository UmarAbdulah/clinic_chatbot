import { sql, type Tx } from "./db";
import { inviteByEmail } from "./supabase/admin";

/** The account for this email, inviting it first if there isn't one. Caller must be allowed to add members. */
export async function findOrInviteUser(email: string): Promise<string> {
  // auth.users isn't readable through row level security; this lookup returns only an id.
  const [u] = await sql()`select id from auth.users where lower(email) = ${email}`;
  return u ? (u.id as string) : inviteByEmail(email);
}

/** Members with their email addresses. Run after checking access to the clinic. */
export async function listMembers(clinicId: string) {
  return sql()<{ user_id: string; role: "owner" | "staff"; email: string }[]>`
    select m.user_id, m.role, u.email from clinic_members m join auth.users u on u.id = m.user_id
    where m.clinic_id = ${clinicId} order by m.role, u.email`;
}

export async function addMember(tx: Tx, clinicId: string, userId: string, role: "owner" | "staff") {
  await tx`insert into clinic_members (clinic_id, user_id, role) values (${clinicId}, ${userId}, ${role})
    on conflict (clinic_id, user_id) do update set role = excluded.role`;
}
