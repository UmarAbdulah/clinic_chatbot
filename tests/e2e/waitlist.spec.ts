import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const CARTER = "00000000-0000-4000-8000-000000000012";
const NAIDOO = "00000000-0000-4000-8000-000000000013";
const id = (n: number) => `00000000-0000-4000-8000-000000000${400 + n}`;
const connect = () => postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });

/** An open offer with two people on it, a finished one with a winner, and someone to remove. */
test.beforeAll(async () => {
  const sql = connect();
  const people = [["Nia Next", "waiting"], ["Otto Open", "waiting"], ["Walt Winner", "fulfilled"], ["Lara Late", "waiting"], ["Rex Remove", "waiting"]];
  for (const [i, [name, status]] of people.entries()) {
    await sql`insert into contacts (id, clinic_id, phone, wa_consent) values (${id(i + 1)}, ${CLINIC}, ${"+44770090040" + (i + 1)}, true) on conflict do nothing`;
    await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(i + 11)}, ${CLINIC}, ${id(i + 1)}, ${name}) on conflict do nothing`;
    await sql`insert into waitlist_entries (id, clinic_id, patient_id, doctor_id, status, created_at)
      values (${id(i + 21)}, ${CLINIC}, ${id(i + 11)}, ${i === 1 ? CARTER : null}, ${status}, now() - make_interval(days => ${6 - i})) on conflict do nothing`;
  }
  await sql`insert into slot_offers (id, clinic_id, doctor_id, starts_at, status) values
    (${id(41)}, ${CLINIC}, ${NAIDOO}, now() + interval '3 days', 'open'),
    (${id(42)}, ${CLINIC}, ${CARTER}, now() + interval '2 days', 'claimed') on conflict do nothing`;
  for (const [offer, who, sent, response] of [[41, 1, true, null], [41, 2, false, null], [42, 3, true, "yes"], [42, 4, true, "late"]] as const) {
    await sql`insert into slot_offer_recipients (clinic_id, offer_id, waitlist_entry_id, contact_id, sent_at, response)
      values (${CLINIC}, ${id(offer)}, ${id(who + 20)}, ${id(who)}, ${sent ? sql`now()` : null}, ${response}) on conflict do nothing`;
  }
  await sql.end();
});

async function open(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/waitlist");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const region = (page: Page, name: string) => page.getByRole("region", { name });

test("the line is numbered and says who is waiting for what", async ({ page }) => {
  await open(page);
  const nia = region(page, "The line").getByRole("listitem").filter({ hasText: "Nia Next" });
  await expect(nia).toContainText("Waiting 6 days");
  await expect(nia).toContainText("Any doctor");
  await expect(nia).toContainText(/\d+(st|nd|rd|th)/);
  await expect(nia).toContainText("waiting for reply");
  await expect(region(page, "The line").getByRole("listitem").filter({ hasText: "Otto Open" })).toContainText("Dr James Carter");
  await expect(region(page, "The line")).not.toContainText("Walt Winner");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("finished races say who got the time", async ({ page }) => {
  await open(page);
  const done = region(page, "Finished races");
  await expect(done).toContainText("Filled by Walt Winner");
  await expect(done).toContainText("Replied too late");
});

test("a YES that arrives while watching finishes the race on screen", async ({ page }) => {
  await open(page);
  const stage = region(page, "Now offering");
  await expect(stage).toContainText("Waiting for a YES");
  await expect(stage).toContainText("Waiting for reply");
  await expect(stage).toContainText("Message not sent");
  const sql = connect();
  await sql`update slot_offer_recipients set response = 'yes' where offer_id = ${id(41)} and contact_id = ${id(1)}`;
  await sql`update slot_offers set status = 'claimed' where id = ${id(41)}`;
  await sql.end();
  await expect(stage).toContainText("Filled by Nia Next", { timeout: 20_000 });
});

test("removing someone takes their ticket out of the line", async ({ page }) => {
  await open(page);
  const line = region(page, "The line");
  page.on("dialog", (d) => d.accept());
  await line.getByRole("button", { name: "Remove Rex Remove" }).click();
  await expect(line).not.toContainText("Rex Remove");
});

test("fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(region(page, "The line")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
