import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import postgres from "postgres";

const PG_BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const ROOT = path.resolve(__dirname, "../..");

function asPgUser(cmd: string, args: string[]) {
  // initdb refuses to run as root; drop to the postgres OS user when needed.
  if (process.getuid?.() === 0) return { cmd: "runuser", args: ["-u", "postgres", "--", cmd, ...args] };
  return { cmd, args };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

export async function applyMigrations(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(fs.readFileSync(path.join(__dirname, "auth-stub.sql"), "utf8"));
    const dir = path.join(ROOT, "supabase", "migrations");
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
        await sql.unsafe(fs.readFileSync(path.join(dir, f), "utf8"));
      }
    }
  } finally {
    await sql.end();
  }
}

export async function startTestDb(): Promise<{ url: string; stop(): Promise<void> }> {
  if (process.env.TEST_DATABASE_URL) {
    // Use an existing empty database (e.g. a local Postgres on a dev machine).
    const url = process.env.TEST_DATABASE_URL;
    await applyMigrations(url);
    return { url, stop: async () => {} };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "floeai-pg-"));
  if (process.getuid?.() === 0) execFileSync("chown", ["postgres:postgres", dir]);
  const port = await freePort();
  const init = asPgUser(path.join(PG_BIN, "initdb"), ["-D", dir, "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
  execFileSync(init.cmd, init.args, { stdio: "ignore" });
  const start = asPgUser(path.join(PG_BIN, "pg_ctl"), [
    "-D", dir, "-o", `-p ${port} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off`, "-w", "start",
  ]);
  execFileSync(start.cmd, start.args, { stdio: "ignore" });
  const url = `postgres://postgres@127.0.0.1:${port}/postgres`;
  await applyMigrations(url);
  return {
    url,
    stop: async () => {
      const stop = asPgUser(path.join(PG_BIN, "pg_ctl"), ["-D", dir, "-m", "immediate", "stop"]);
      await new Promise<void>((resolve) => spawn(stop.cmd, stop.args, { stdio: "ignore" }).on("exit", () => resolve()));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Empty every public table (keeps schema). */
export async function resetTestDb(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const tables = await sql<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`;
    const names = tables.map((t) => `public."${t.tablename}"`);
    names.push("auth.users");
    await sql.unsafe(`truncate ${names.join(", ")} restart identity cascade`);
  } finally {
    await sql.end();
  }
}
