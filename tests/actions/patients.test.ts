import { describe, it, expect, beforeEach, vi } from "vitest";
import { asService } from "@/lib/db";
import { searchPatients } from "@/lib/dashboard/patients";
import { removeFromWaitlist } from "@/app/(clinic)/c/[slug]/waitlist/actions";
import { deletePatientAction } from "@/app/(clinic)/c/[slug]/patients/actions";
import { GET as exportRoute } from "@/app/(clinic)/c/[slug]/patients/[id]/export/route";
import { loginAs } from "../auth-mock";
import { resetDb, makeClinic, makeContact, makePatient, makeUser, makeMember } from "../factories";

vi.mock("@/lib/supabase/server", () => import("../auth-mock"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let clinic: any, owner: any, staff: any, sara: any, contact: any, otherPatient: any;

beforeEach(async () => {
  await resetDb();
  await asService(async (tx) => {
    clinic = await makeClinic(tx, { slug: "sunrise" });
    owner = await makeUser(tx, "owner@sunrise.test");
    staff = await makeUser(tx, "staff@sunrise.test");
    await makeMember(tx, owner.id, clinic.id, "owner");
    await makeMember(tx, staff.id, clinic.id, "staff");
    contact = await makeContact(tx, clinic.id, { phone: "+447700900123" });
    sara = await makePatient(tx, contact.id, { name: "Sara Khan" });
    await makePatient(tx, contact.id, { name: "Ali Khan", relation: "child" });
    const other = await makeClinic(tx);
    await makeMember(tx, owner.id, other.id, "owner");
    const c = await makeContact(tx, other.id);
    otherPatient = await makePatient(tx, c.id, { name: "Someone Else" });
  });
  loginAs(owner);
});

const q = <T = any>(fn: Parameters<typeof asService>[0]) => asService(fn) as Promise<T>;
const download = (id: string) =>
  exportRoute(new Request("http://test/x"), { params: Promise.resolve({ slug: "sunrise", id }) });

describe("patient search", () => {
  const names = async (term: string) =>
    (await q((tx) => searchPatients(tx, clinic.id, term))).flatMap((g: any) => g.patients.map((p: any) => p.name));

  it("groups a family under one phone number", async () => {
    const groups: any[] = await q((tx) => searchPatients(tx, clinic.id, ""));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ phone: "+447700900123", patients: [{ name: "Ali Khan" }, { name: "Sara Khan" }] });
  });

  it("finds by part of a name or a phone number typed the local way", async () => {
    expect(await names("sara")).toEqual(["Ali Khan", "Sara Khan"]);
    expect(await names("07700 900123")).toEqual(["Ali Khan", "Sara Khan"]);
    expect(await names("nobody")).toEqual([]);
    expect(await names("%")).toEqual([]);
  });
});

describe("export and delete", () => {
  it("downloads everything held about the patient and records it", async () => {
    const res = await download(sara.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(await res.json()).toMatchObject({ patient: { name: "Sara Khan" }, contact: { phone: "+447700900123" } });
    const [log] = await q((tx) => tx`select action, target from audit_log`);
    expect({ ...log }).toEqual({ action: "export_patient", target: sara.id });
  });

  it("deletes: name replaced and audited", async () => {
    expect(await deletePatientAction("sunrise", sara.id)).toEqual({ ok: true });
    const [p] = await q((tx) => tx`select name, deleted from patients where id = ${sara.id}`);
    expect({ ...p }).toEqual({ name: "Deleted patient", deleted: true });
    const log = await q((tx) => tx`select action, user_id from audit_log`);
    expect(log.map((l: any) => ({ ...l }))).toEqual([{ action: "delete_patient", user_id: owner.id }]);
  });

  it("is for the clinic owner only", async () => {
    loginAs(staff);
    expect(await deletePatientAction("sunrise", sara.id)).toMatchObject({ ok: false, error: expect.stringMatching(/owner/i) });
    expect((await download(sara.id)).status).toBe(403);
    const [p] = await q((tx) => tx`select deleted from patients where id = ${sara.id}`);
    expect(p.deleted).toBe(false);
  });

  it("never reaches another clinic's patient", async () => {
    expect(await deletePatientAction("sunrise", otherPatient.id)).toMatchObject({ ok: false });
    expect((await download(otherPatient.id)).status).toBe(404);
    const [p] = await q((tx) => tx`select deleted from patients where id = ${otherPatient.id}`);
    expect(p.deleted).toBe(false);
  });
});

describe("waitlist", () => {
  it("staff can remove an entry", async () => {
    const [w] = await q((tx) => tx`insert into waitlist_entries (clinic_id, patient_id) values (${clinic.id}, ${sara.id}) returning id`);
    loginAs(staff);
    expect(await removeFromWaitlist("sunrise", w.id)).toEqual({ ok: true });
    const [row] = await q((tx) => tx`select status from waitlist_entries`);
    expect(row.status).toBe("cancelled");
    expect(await removeFromWaitlist("sunrise", w.id)).toMatchObject({ ok: false });
  });
});
