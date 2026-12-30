import { describe, it, expect } from "vitest";
import { dbSsl } from "@/lib/db";

describe("database encryption", () => {
  it("is required for any database that is not on this computer", () => {
    expect(dbSsl("postgres://postgres.abc:pw@aws-0-eu-west-2.pooler.supabase.com:6543/postgres")).toBe("require");
    expect(dbSsl("postgres://postgres:pw@db.abc.supabase.co:5432/postgres?sslmode=disable")).toBe("require");
  });

  it("is off for the local test and demo databases, which have no certificate", () => {
    expect(dbSsl("postgres://postgres@127.0.0.1:54329/postgres")).toBe(false);
    expect(dbSsl("postgres://postgres@localhost:5432/postgres")).toBe(false);
  });
});
