import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

let client: Sql | null = null;

/** Shared connection pool. Created on first use so builds don't need a DB. */
export function sql(): Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = postgres(url, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      onnotice: () => {},
      // Supabase's transaction pooler doesn't support prepared statements.
      prepare: false,
    });
  }
  return client;
}

/** Run in a transaction as the service role (bypasses RLS). Webhook, cron, bot. */
export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`set local role service_role`;
    return fn(tx);
  }) as Promise<T>;
}

/** Run in a transaction as a logged-in user, so RLS applies. Dashboard. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
