import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const CONTACT = "00000000-0000-4000-8000-000000000501";

/** Three WhatsApp messages this month: two replies (one read) and a reminder that failed. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`insert into contacts (id, clinic_id, phone) values (${CONTACT}, ${CLINIC}, '+447700900501') on conflict do nothing`;
  for (const [category, status] of [["service", "read"], ["service", "delivered"], ["utility", "failed"]] as const) {
    await sql`insert into messages (clinic_id, contact_id, direction, channel, type, status, pricing_category, billable)
      select ${CLINIC}, ${CONTACT}, 'out', 'whatsapp', 'text', ${status}, ${category}, true
      where not exists (select 1 from messages where contact_id = ${CONTACT} and status = ${status})`;
  }
  await sql.end();
});

async function open(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/usage");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the receipt adds up the month and says it is an estimate", async ({ page }) => {
  await open(page);
  const receipt = page.getByRole("region", { name: "Running tab" });
  await expect(receipt).toContainText("Estimate");
  await expect(receipt).toContainText("2 of 1,000");
  await expect(receipt).toContainText("998 left");
  const delivery = page.getByRole("region", { name: "Delivery" });
  await expect(delivery.getByTestId("failed")).toContainText("1");
  await expect(delivery.getByTestId("read")).toContainText("1");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("an earlier month with nothing sent still reads clearly", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Previous month" }).click();
  const receipt = page.getByRole("region", { name: "Running tab" });
  await expect(receipt).toContainText("$0.00");
  await expect(receipt).toContainText("Nothing sent");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(receipt).toContainText("2 of 1,000");
});

test("days still to come are not shown as days with nothing sent", async ({ page }) => {
  await open(page);
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()).split("-").map(Number);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = page.getByRole("region", { name: "Day by day" }).getByRole("button");
  await expect(days).toHaveCount(length);
  await expect(page.getByRole("region", { name: "Day by day" }).getByRole("button", { name: /still to come/ })).toHaveCount(length - d);
});

test("fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByRole("region", { name: "Running tab" })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
