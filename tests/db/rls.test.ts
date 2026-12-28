import { describe, it, expect, beforeEach } from "vitest";
import { asService, asUser } from "@/lib/db";
import { resetDb, makeClinic, makeContact, makePatient, makeUser, makeMember } from "../factories";

beforeEach(resetDb);

async function twoClinics() {
  return asService(async (tx) => {
    const a = await makeClinic(tx, { name: "A" });
    const b = await makeClinic(tx, { name: "B" });
    const pa = await makePatient(tx, (await makeContact(tx, a.id)).id, { name: "Patient A" });
    const pb = await makePatient(tx, (await makeContact(tx, b.id)).id, { name: "Patient B" });
    const member = await makeUser(tx, "staff@a.test");
    await makeMember(tx, member.id, a.id, "staff");
    const admin = await makeUser(tx, "admin@floeai.dev");
    await tx`insert into platform_admins (user_id) values (${admin.id})`;
    const outsider = await makeUser(tx, "nobody@x.test");
    return { a, b, pa, pb, member, admin, outsider };
  });
}

describe("row level security", () => {
  it("member sees only their own clinic's patients", async () => {
    const s = await twoClinics();
    const rows = await asUser(s.member.id, (tx) => tx`select name from patients`);
    expect(rows.map((r) => r.name)).toEqual(["Patient A"]);
  });

  it("member cannot update another clinic's patient", async () => {
    const s = await twoClinics();
    const res = await asUser(s.member.id, (tx) => tx`update patients set name = 'hacked' where id = ${s.pb.id}`);
    expect(res.count).toBe(0);
  });

  it("platform admin sees all clinics", async () => {
    const s = await twoClinics();
    const rows = await asUser(s.admin.id, (tx) => tx`select id from patients`);
    expect(rows).toHaveLength(2);
  });

  it("non-member sees nothing", async () => {
    const s = await twoClinics();
    const rows = await asUser(s.outsider.id, (tx) => tx`select id from clinics`);
    expect(rows).toHaveLength(0);
  });
});
