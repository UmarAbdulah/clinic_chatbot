import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

let client: Sql | null = null;

/** Encrypted unless the database is on this computer, whatever the connection string says. */
export function dbSsl(url: string): "require" | false {
  return ["127.0.0.1", "localhost"].includes(new URL(url).hostname) ? false : "require";
}

/** Shared connection pool. Created on first use so builds don't need a DB. */
export function sql(): Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = postgres(url, {
      ssl: dbSsl(url),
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

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Run in a transaction as a logged-in user, so RLS applies. Dashboard. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  // The id is written into the statement so that becoming the user costs one trip to the database, not three.
  // That is only safe because nothing but a plain id gets past this line.
  if (!UUID.test(userId)) throw new Error("Not a user id");
  return sql().begin(async (tx) => {
    await tx.unsafe(`select set_config('role', 'authenticated', true), set_config('request.jwt.claim.sub', '${userId}', true)`);
    return fn(tx);
  }) as Promise<T>;
}
