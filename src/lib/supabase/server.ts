import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { REMEMBER_COOKIE, sessionCookieOptions } from "../session-cookies";

/** Supabase client for server components, actions and route handlers. Used for login only; data goes through lib/db. */
export async function createClient({ remember }: { remember?: boolean } = {}) {
  // Login checks only make sense for a real request (and read the clock), so never prerender past here.
  await connection();
  const store = await cookies();
  const keep = remember ?? store.get(REMEMBER_COOKIE)?.value !== "0";
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, sessionCookieOptions(c.options, keep));
        } catch {
          // Server components can't set cookies; src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
