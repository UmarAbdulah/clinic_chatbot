import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "@/lib/session-cookies";

const options = { path: "/", maxAge: 3600, expires: new Date("2030-01-01") };

describe("sessionCookieOptions", () => {
  it("leaves the lifetime alone when the person asked to be remembered", () => {
    expect(sessionCookieOptions(options, true)).toEqual(options);
  });

  it("drops the lifetime otherwise, so the cookie ends with the browser session", () => {
    expect(sessionCookieOptions(options, false)).toEqual({ path: "/" });
  });

  it("still lets a cookie be removed", () => {
    expect(sessionCookieOptions({ path: "/", maxAge: 0 }, false)).toEqual({ path: "/", maxAge: 0 });
  });
});
