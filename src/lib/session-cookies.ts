/** Set to "0" when someone signs in without ticking "Remember me". */
export const REMEMBER_COOKIE = "remember";

/** Without a lifetime a cookie ends with the browser session. A maxAge of 0 is a removal, so it stays. */
export function sessionCookieOptions<T extends { maxAge?: number; expires?: Date | number }>(options: T, remember: boolean): T {
  if (remember || options.maxAge === 0) return options;
  const session = { ...options };
  delete session.maxAge;
  delete session.expires;
  return session;
}
