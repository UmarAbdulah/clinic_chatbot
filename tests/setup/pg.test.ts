import { describe, it, expect, inject } from "vitest";
import postgres from "postgres";

describe("test postgres harness", () => {
  it("provides a database url", () => {
    expect(inject("databaseUrl")).toMatch(/^postgres:\/\//);
  });

  it("auth.uid() returns the jwt sub claim like Supabase", async () => {
    const sql = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
    const uid = "11111111-1111-1111-1111-111111111111";
    const [row] = await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claim.sub', ${uid}, true)`;
      return tx`select auth.uid() as uid`;
    });
    expect(row.uid).toBe(uid);
    await sql.end();
  });
});
