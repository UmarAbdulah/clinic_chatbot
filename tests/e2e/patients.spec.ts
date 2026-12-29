import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const NAIDOO = "00000000-0000-4000-8000-000000000013";
const id = (n: number) => `00000000-0000-4000-8000-0000000007${String(n).padStart(2, "0")}`;

/** One family on one phone: the mother has a past visit, a missed one and one coming. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`insert into contacts (id, clinic_id, phone, is_simulator, wa_consent, wa_consent_source) values (${id(1)}, ${CLINIC}, '+447700955501', true, true, 'staff_ticked') on conflict do nothing`;
  await sql`insert into patients (id, clinic_id, contact_id, name, relation) values (${id(11)}, ${CLINIC}, ${id(1)}, 'Zara Family', 'self'), (${id(12)}, ${CLINIC}, ${id(1)}, 'Yusuf Family', 'child') on conflict do nothing`;
  for (const [days, status] of [[-200, "completed"], [-30, "no_show"], [6, "confirmed"]] as const) {
    await sql`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp, status)
      select ${CLINIC}, ${NAIDOO}, ${id(11)}, t, t + interval '15 minutes', 'staff', false, ${status}
      from (select ((now() at time zone 'Europe/London')::date + ${days}::int + '15:45'::time) at time zone 'Europe/London' as t) x
      where not exists (select 1 from appointments where patient_id = ${id(11)} and status = ${status})`;
  }
  await sql.end();
});

async function open(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/patients");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const family = (page: Page) => page.getByTestId("household").filter({ hasText: "Zara Family" });

test("typing part of a number finds the household, and Enter opens the first person", async ({ page }) => {
  await open(page);
  const search = page.getByRole("searchbox", { name: "Search patients" });
  await search.fill("955 501");
  await expect(page.getByTestId("household")).toHaveCount(1);
  await expect(family(page)).toContainText("Yusuf Family");
  await expect(family(page)).toContainText("Next:");
  await expect(family(page).locator("mark")).toHaveText("955501");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await search.press("Enter");
  await page.waitForURL(/\/patients\/[0-9a-f-]{36}$/);
});

test("the counts at the top filter the list", async ({ page }) => {
  await open(page);
  // Someone with a visit ahead must not also read as having nothing ahead (Cal Booked has only the coming one).
  await expect(page.getByRole("link", { name: /Next:/ }).filter({ hasText: "Nothing coming up" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Cal Booked/ })).toContainText("First visit coming up");
  const families = page.getByRole("button", { name: /Families/ });
  await families.click();
  await expect(families).toHaveAttribute("aria-pressed", "true");
  await expect(family(page)).toBeVisible();
  await expect(page.getByTestId("household").filter({ hasText: "Cal Booked" })).toHaveCount(0);
  await families.click();
  await expect(page.getByTestId("household").filter({ hasText: "Cal Booked" })).toHaveCount(1);
});

test("the record tells the story, and switches between family members", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: /Zara Family/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Zara Family");
  // The next visit and how often they turn up are readable without scrolling the history.
  await expect(page.getByTestId("next-visit")).toContainText("Dr Priya Naidoo");
  await expect(page.getByTestId("turned-up")).toContainText("50%");
  const line = page.getByRole("list", { name: "Visits" });
  await expect(line.getByRole("listitem")).toHaveCount(3);
  await expect(line).toContainText("months apart");
  await expect(line).toContainText("Today");
  await page.getByRole("button", { name: "Missed" }).click();
  await expect(line.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Export data" })).toBeVisible();
  await page.getByRole("link", { name: /Yusuf Family/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Yusuf Family");
  await expect(page.getByText("No visits yet. Their story starts with the first booking.")).toBeVisible();
});

test("on a phone neither page scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: /Zara Family/ }).click();
  await expect(page.getByRole("list", { name: "Visits" })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
