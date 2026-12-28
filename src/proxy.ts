import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { REMEMBER_COOKIE, sessionCookieOptions } from "./lib/session-cookies";

/** Keeps the login session fresh. Access checks happen where data is read (lib/auth.ts), not here. */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        const keep = request.cookies.get(REMEMBER_COOKIE)?.value !== "0";
        for (const c of list) request.cookies.set(c.name, c.value);
        response = NextResponse.next({ request });
        for (const c of list) response.cookies.set(c.name, c.value, sessionCookieOptions(c.options, keep));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  // Meta's webhook and the scheduled job have no login session.
  matcher: ["/((?!api/whatsapp|api/cron|_next/static|_next/image|favicon.ico).*)"],
};
