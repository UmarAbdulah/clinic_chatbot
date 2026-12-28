"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; sent?: boolean };

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email) return { error: "Enter your email address" };
  const supabase = await createClient();

  if (form.get("method") === "link") {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${process.env.APP_URL ?? ""}/auth/callback` },
    });
    // Same answer whether or not the address has an account.
    if (error && error.status !== 422 && error.status !== 400) return { error: "Could not send the link. Try again in a minute." };
    return { sent: true };
  }

  if (!password) return { error: "Enter your password, or use the email link" };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email or password is not right" };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
