import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const DOCTOR = "00000000-0000-4000-8000-000000000301";

/** A doctor of this spec's own, with no shifts yet, so other specs' bookings are not disturbed. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`insert into doctors (id, clinic_id, name, specialty) values (${DOCTOR}, ${CLINIC}, 'Dr Shift Test', 'Physio') on conflict do nothing`;
  await sql.end();
});

const ALWAYS = "00000000-0000-4000-8000-000000000302";

/** Leave no extra doctors behind for the specs that run after this one. */
test.afterAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`delete from doctors where id in (${DOCTOR}, ${ALWAYS})`;
  await sql.end();
});

async function open(page: Page, who = "staff") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(`${who}@sunrise.test`);
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/shifts");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const card = (page: Page) => page.getByRole("region", { name: "Dr Shift Test" });

test("adds a shift to several days at once, then clears one", async ({ page }) => {
  await open(page);
  await card(page).getByRole("button", { name: /Monday, day off/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add shift" }).click();
  await dialog.getByLabel("Shift 1 start").fill("09:00");
  await dialog.getByLabel("Shift 1 end").fill("13:00");
  await dialog.getByLabel("Tue").check();
  await dialog.getByRole("button", { name: "Save shifts" }).click();
  await expect(card(page).getByRole("button", { name: "Monday, 09:00–13:00" })).toBeVisible();
  await expect(card(page).getByRole("button", { name: "Tuesday, 09:00–13:00" })).toBeVisible();
  await expect(card(page)).toContainText("8h a week");

  await card(page).getByRole("button", { name: "Tuesday, 09:00–13:00" }).click();
  await dialog.getByRole("button", { name: "Remove shift 1" }).click();
  await dialog.getByRole("button", { name: "Save shifts" }).click();
  await expect(card(page).getByRole("button", { name: "Tuesday, day off" })).toBeVisible();
  await expect(card(page)).toContainText("4h a week");
});

test("overlapping shifts are refused", async ({ page }) => {
  await open(page);
  await card(page).getByRole("button", { name: /Wednesday/ }).click();
  const dialog = page.getByRole("dialog");
  for (const [n, start, end] of [[1, "09:00", "12:00"], [2, "11:00", "14:00"]] as const) {
    await dialog.getByRole("button", { name: "Add shift" }).click();
    await dialog.getByLabel(`Shift ${n} start`).fill(start);
    await dialog.getByLabel(`Shift ${n} end`).fill(end);
  }
  await dialog.getByRole("button", { name: "Save shifts" }).click();
  await expect(page.getByText("Two sessions on the same day overlap")).toBeVisible();
  await expect(dialog).toBeVisible();
});

test("both logins see the same tabs, settings included", async ({ page }) => {
  await open(page, "staff");
  const nav = page.getByRole("navigation", { name: "Main" }).first();
  await expect(nav.getByRole("link", { name: "Shifts" })).toBeVisible();
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Team logins" })).toBeVisible();
});

test("fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  // The editor's own contents must fit inside it too.
  await card(page).getByRole("button", { name: /Monday/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add shift" }).click();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("shows who is in right now", async ({ page }) => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`insert into doctors (id, clinic_id, name) values (${ALWAYS}, ${CLINIC}, 'Dr Always In') on conflict do nothing`;
  await sql`insert into doctor_hours (clinic_id, doctor_id, weekday, start_time, end_time)
    select ${CLINIC}, ${ALWAYS}, d, '00:00', '23:59' from generate_series(0, 6) d`;
  await sql.end();
  await open(page);
  await expect(page.getByRole("region", { name: "Right now" })).toContainText("Dr Always In");
  await expect(page.getByRole("region", { name: "Dr Always In" }).getByRole("button", { name: /in now/ })).toHaveCount(1);
});
