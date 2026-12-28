import { createClient } from "@supabase/supabase-js";

/**
 * Sends a Supabase invitation email and returns the new user's id.
 * Uses the service key, so only call it after checking the caller may invite.
 */
export async function inviteByEmail(email: string): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${process.env.APP_URL ?? ""}/auth/callback`,
  });
  if (error || !data.user) throw new Error(`Invite failed: ${error?.message}`);
  return data.user.id;
}
