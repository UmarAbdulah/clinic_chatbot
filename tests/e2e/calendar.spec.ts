import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const NAIDOO = "00000000-0000-4000-8000-000000000013";
const id = (n: number) => `00000000-0000-4000-8000-0000000008${String(n).padStart(2, "0")}`;

function nextWorkingDay() {
  const d = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()));
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

/** One booking and one cancellation on the next working day. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  for (const [n, name, time, status] of [[1, "Cal Booked", "11:00", "booked"], [2, "Cal Gone", "14:00", "cancelled"]] as const) {
    await sql`insert into contacts (id, clinic_id, phone, is_simulator) values (${id(n)}, ${CLINIC}, ${"+4477009008" + n + "0"}, true) on conflict do nothing`;
    await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(n + 10)}, ${CLINIC}, ${id(n)}, ${name}) on conflict do nothing`;
    await sql`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp, status)
      select ${CLINIC}, ${NAIDOO}, ${id(n + 10)}, t, t + interval '15 minutes', 'staff', false, ${status}
      from (select (${nextWorkingDay()}::date + ${time}::time) at time zone 'Europe/London' as t) x
      where not exists (select 1 from appointments where patient_id = ${id(n + 10)})`;
  }
  await sql.end();
});

async function open(page: Page, query = "") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto(`/c/sunrise/calendar${query}`);
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the week shows how full each working day is, with cancellations kept in view", async ({ page }) => {
  await open(page, `?date=${nextWorkingDay()}`);
  const days = page.getByTestId("day");
  await expect(days).toHaveCount(5);
  await expect(days.first()).toContainText(/\d+% booked/);
  await expect(page.getByRole("button", { name: /^Cal Booked, .*Pending$/ })).toBeVisible();
  await page.getByRole("button", { name: /^Cal Gone, .*Cancelled$/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Cancelled");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a caller's next free time is one press from the booking form", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Afternoon" }).click();
  const tickets = page.getByRole("group", { name: "Next free times" }).getByRole("button");
  await expect(tickets.first()).toContainText("pm");
  await tickets.first().click();
  await expect(page.getByRole("dialog").getByLabel("Time")).not.toHaveValue("");
});

test("day view names the open windows, and a doctor can be picked out", async ({ page }) => {
  await open(page, `?date=${nextWorkingDay()}&view=day`);
  await expect(page.getByTestId("track")).toHaveCount(3);
  await expect(page.getByTestId("track").first()).toContainText("open");
  await page.getByRole("link", { name: "Dr Priya Naidoo" }).click();
  await expect(page.getByTestId("track")).toHaveCount(1);
  await page.getByRole("button", { name: /^Cal Booked/ }).click();
  await expect(page.getByRole("dialog")).toContainText("View patient record");
});

test("on a phone nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `?date=${nextWorkingDay()}`);
  await expect(page.getByTestId("day")).toHaveCount(5);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Day", exact: true }).click();
  await expect(page.getByRole("list", { name: "Dr Priya Naidoo" })).toContainText("Cal Booked");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
