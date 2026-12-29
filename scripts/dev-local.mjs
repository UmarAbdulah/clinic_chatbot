// Runs the whole app on this computer with no cloud accounts: a local Postgres, a tiny stand-in for
// Supabase Auth, and Next.js. FOR DEVELOPMENT AND DEMOS ON YOUR OWN MACHINE ONLY.
//
//   npm run dev:local              start (data is kept in .local/)
//   npm run dev:local -- --reset   wipe the local data first
//   npm run dev:local -- --prod    build and run the production server
//
// LOCAL_NAME=e2e (with PORT, LOCAL_PG_PORT, LOCAL_AUTH_PORT) runs a second, separate copy for tests.
import { execFileSync, spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Always inside .local/, so --reset can never delete anything else.
const LOCAL = path.join(ROOT, ".local", path.basename(process.env.LOCAL_NAME || "main"));
const DATA = path.join(LOCAL, "pg");
const APP_PORT = Number(process.env.PORT ?? 3000);
const PG_PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);
const AUTH_PORT = Number(process.env.LOCAL_AUTH_PORT ?? 54321);
const PASSWORD = "demo1234";
const APP_URL = `http://localhost:${APP_PORT}`;
const DB_URL = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;

const PG_BIN = [
  process.env.PG_BIN,
  "/opt/homebrew/opt/postgresql@16/bin",
  "/usr/local/opt/postgresql@16/bin",
  "/usr/lib/postgresql/16/bin",
].find((d) => d && fs.existsSync(path.join(d, "pg_ctl")));
if (!PG_BIN) {
  console.error("PostgreSQL 16 not found. Install it (brew install postgresql@16) or set PG_BIN.");
  process.exit(1);
}
const pgEnv = { ...process.env, LC_ALL: process.env.LC_ALL || "en_US.UTF-8" };
const pg = (cmd, args) => execFileSync(path.join(PG_BIN, cmd), args, { env: pgEnv, stdio: "ignore" });

// ── Database ──
if (process.argv.includes("--reset")) {
  try { pg("pg_ctl", ["-D", DATA, "-m", "immediate", "stop"]); } catch {}
  fs.rmSync(LOCAL, { recursive: true, force: true });
}
fs.mkdirSync(LOCAL, { recursive: true });
if (!fs.existsSync(path.join(DATA, "PG_VERSION"))) pg("initdb", ["-D", DATA, "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
try { pg("pg_ctl", ["-D", DATA, "status"]); } catch {
  pg("pg_ctl", ["-D", DATA, "-l", path.join(LOCAL, "postgres.log"), "-o",
    `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, "-w", "start"]);
}

const sql = postgres(DB_URL, { max: 3, onnotice: () => {} });
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
await sql`create schema if not exists local_dev`;
await sql`create table if not exists local_dev.applied (name text primary key)`;
async function once(name, fn) {
  const [done] = await sql`select 1 from local_dev.applied where name = ${name}`;
  if (done) return;
  await fn();
  await sql`insert into local_dev.applied (name) values (${name})`;
}
await once("auth-stub", () => sql.unsafe(read("tests", "setup", "auth-stub.sql")));
for (const f of fs.readdirSync(path.join(ROOT, "supabase", "migrations")).sort()) {
  await once(f, () => sql.unsafe(read("supabase", "migrations", f)));
}
await once("seed", async () => {
  for (const email of ["admin@floeai.dev", "owner@sunrise.test", "staff@sunrise.test"]) {
    await sql`insert into auth.users (email) values (${email}) on conflict do nothing`;
  }
  await sql.unsafe(read("supabase", "seed.sql"));
});

// ── Secrets for this machine only ──
const secretsFile = path.join(LOCAL, "secrets.json");
if (!fs.existsSync(secretsFile)) {
  const r = () => randomBytes(32).toString("base64");
  fs.writeFileSync(secretsFile, JSON.stringify({ jwt: r(), token: r(), cron: randomUUID(), meta: randomUUID(), verify: randomUUID(), anon: randomUUID(), service: randomUUID() }), { mode: 0o600 });
}
const secrets = JSON.parse(fs.readFileSync(secretsFile, "utf8"));

// ── Stand-in for Supabase Auth ──
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const hmac = (s) => createHmac("sha256", secrets.jwt).update(s).digest("base64url");
function sign(claims, seconds) {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ ...claims, exp: Math.floor(Date.now() / 1000) + seconds })}`;
  return `${body}.${hmac(body)}`;
}
function verify(token, use) {
  const [h, p, s] = String(token ?? "").split(".");
  if (!s) return null;
  const good = Buffer.from(hmac(`${h}.${p}`));
  if (s.length !== good.length || !timingSafeEqual(Buffer.from(s), good)) return null;
  const c = JSON.parse(Buffer.from(p, "base64url").toString());
  return c.exp > Date.now() / 1000 && c.use === use ? c : null;
}
const userJson = (u) => ({ id: u.id, email: u.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
function session(u) {
  const claims = { sub: u.id, email: u.email, role: "authenticated" };
  return {
    access_token: sign({ ...claims, use: "access" }, 3600), token_type: "bearer", expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: sign({ ...claims, use: "refresh" }, 30 * 86400), user: userJson(u),
  };
}
const byEmail = async (email) => (await sql`select id, email from auth.users where email = ${String(email ?? "").toLowerCase()}`)[0];
function printLink(email, id, type) {
  console.log(`\n  ✉  ${type} link for ${email}:\n     ${APP_URL}/auth/callback?token_hash=${sign({ sub: id, email, use: "link" }, 3600)}&type=${type}\n`);
}

const auth = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch {}
  const bearer = req.headers.authorization?.replace(/^Bearer /, "");
  const bad = () => send(400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" });

  try {
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const u = await byEmail(body.email);
      return u && body.password === PASSWORD ? send(200, session(u)) : bad();
    }
    if (url.pathname === "/auth/v1/token") {
      const c = verify(body.refresh_token, "refresh");
      return c ? send(200, session({ id: c.sub, email: c.email })) : bad();
    }
    if (url.pathname === "/auth/v1/user") {
      const c = verify(bearer, "access");
      return c ? send(200, userJson({ id: c.sub, email: c.email })) : send(401, { msg: "Not logged in" });
    }
    if (url.pathname === "/auth/v1/logout") return send(204);
    if (url.pathname === "/auth/v1/otp") {
      const u = await byEmail(body.email);
      if (u) printLink(u.email, u.id, "magiclink");
      return send(200, {});
    }
    if (url.pathname === "/auth/v1/verify") {
      const c = verify(body.token_hash, "link");
      return c ? send(200, session({ id: c.sub, email: c.email })) : bad();
    }
    if (url.pathname === "/auth/v1/invite" && bearer === secrets.service) {
      const email = String(body.email).toLowerCase();
      await sql`insert into auth.users (email) values (${email}) on conflict do nothing`;
      const u = await byEmail(email);
      printLink(u.email, u.id, "invite");
      return send(200, userJson(u));
    }
    return send(404, { msg: "Not supported by the local auth stand-in" });
  } catch (e) {
    console.error("local auth", e);
    return send(500, { msg: "local auth error" });
  }
});
await new Promise((resolve, reject) => auth.once("error", reject).listen(AUTH_PORT, "127.0.0.1", resolve));

// ── The app ──
// These override anything in .env.local, so a local run can never touch a real database.
const env = {
  ...process.env,
  DATABASE_URL: DB_URL,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${AUTH_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: secrets.anon,
  SUPABASE_SERVICE_ROLE_KEY: secrets.service,
  META_APP_SECRET: secrets.meta,
  META_VERIFY_TOKEN: secrets.verify,
  TOKEN_ENCRYPTION_KEY: secrets.token,
  CRON_SECRET: secrets.cron,
  APP_URL,
};
const next = path.join(ROOT, "node_modules", ".bin", "next");
if (process.argv.includes("--prod")) execFileSync(next, ["build"], { cwd: ROOT, env, stdio: "inherit" });
const app = spawn(next, [process.argv.includes("--prod") ? "start" : "dev", "-p", String(APP_PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: "inherit" });

console.log(`\n  FloeAI Clinic (local)  ${APP_URL}
  Clinic login:  owner@sunrise.test
  Second login:  staff@sunrise.test
  FloeAI admin:  admin@floeai.dev
  Password:      ${PASSWORD}
  Stop with Ctrl+C.\n`);

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  app.kill("SIGTERM");
  auth.close();
  await sql.end({ timeout: 2 }).catch(() => {});
  try { pg("pg_ctl", ["-D", DATA, "-m", "fast", "stop"]); } catch {}
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
app.on("exit", (code) => stop(code ?? 0));
