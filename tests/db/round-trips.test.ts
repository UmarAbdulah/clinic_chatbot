// The database can be far away, so what a page costs is mostly the number of trips to it.
// A tiny pass-through in front of the test database counts them.
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import net from "node:net";
import { asUser, sql } from "@/lib/db";
import { findMembership } from "@/lib/auth";
import TodayPage from "@/app/(clinic)/c/[slug]/page";
import CalendarPage from "@/app/(clinic)/c/[slug]/calendar/page";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeDoctor, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));

let trips = 0;
let proxy: net.Server;
let user: { id: string; email: string };
const sockets: net.Socket[] = [];

beforeAll(async () => {
  await resetDb();
  const real = new URL(process.env.DATABASE_URL!);
  const target = { port: Number(real.port), host: real.hostname };
  proxy = net.createServer((client) => {
    const server = net.connect(target);
    sockets.push(client, server);
    let answered = true;
    client.on("data", (d) => { if (answered) trips++; answered = false; server.write(d); });
    server.on("data", (d) => { answered = true; client.write(d); });
    client.on("error", () => server.destroy());
    server.on("error", () => client.destroy());
  });
  await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
  real.port = String((proxy.address() as net.AddressInfo).port);
  process.env.DATABASE_URL = real.toString();
  process.env.DB_POOL_MAX = "1";
  await sql().begin(async (tx) => {
    const clinic = await makeClinic(tx, { slug: "sunrise" });
    user = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, user.id, clinic.id, "staff");
    for (let i = 0; i < 3; i++) await makeDoctor(tx, clinic.id);
  });
  loginAs(user);
});
afterAll(async () => {
  await sql().end({ timeout: 1 });
  sockets.forEach((s) => s.destroy());
  proxy.close();
});

async function count(fn: () => Promise<unknown>) {
  trips = 0;
  await fn();
  return trips;
}

describe("trips to the database", () => {
  it("starting a user's transaction costs one trip", async () => {
    // begin, become the user, one plain query, commit
    expect(await count(() => asUser(user.id, (tx) => tx`select 1`))).toBeLessThanOrEqual(4);
  });

  it("checking who may open a clinic costs one query", async () => {
    expect(await count(() => findMembership(user, "sunrise"))).toBeLessThanOrEqual(5);
  });
});

const props = () => ({ params: Promise.resolve({ slug: "sunrise" }), searchParams: Promise.resolve({}) });

describe("the busiest screens, with three doctors", () => {
  // Each query is about two trips. These must not grow with the number of doctors or days.
  it("Today", async () => {
    expect(await count(() => TodayPage(props()))).toBeLessThanOrEqual(45);
  });

  it("Calendar, a whole week", async () => {
    expect(await count(() => CalendarPage(props()))).toBeLessThanOrEqual(30);
  });
});

describe("becoming the user", () => {
  it("still puts the access rules on them, and only for that transaction", async () => {
    const [inside] = await asUser(user.id, (tx) => tx`select current_user as role, auth.uid() as uid`);
    expect({ ...inside }).toEqual({ role: "authenticated", uid: user.id });
    const [after] = await sql()`select current_user as role, auth.uid() as uid`;
    expect({ ...after }).toEqual({ role: "postgres", uid: null });
  });

  it("refuses anything that is not a user id", async () => {
    for (const bad of ["", "x' , true); reset role; --", "00000000-0000-0000-0000-000000000000'--"]) {
      await expect(asUser(bad, (tx) => tx`select 1`)).rejects.toThrow("Not a user id");
    }
  });
});
