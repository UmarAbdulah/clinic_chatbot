import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const connect = () => postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });

/** Leave no extra clinic or price behind for the specs that run after this one. */
test.afterAll(async () => {
  const sql = connect();
  await sql`delete from clinics where slug = 'rocket-test'`;
  await sql`delete from message_rates where effective_from = '2035-01-01'`;
  await sql.end();
});

async function open(page: Page, path = "/admin") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@floeai.dev");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(path);
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the fleet shows each clinic on the radar and on a card", async ({ page }) => {
  await open(page);
  const card = page.getByRole("article", { name: "Sunrise Clinic" });
  await expect(card).toContainText("Not live");
  await expect(card).toContainText("Messages this month");
  await expect(page.getByRole("link", { name: "Open dashboard" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Radar" }).getByRole("link", { name: /Sunrise Clinic, not live/ })).toBeVisible();
});

test("the admin cannot get into a clinic's dashboard or patient data", async ({ page }) => {
  await open(page);
  for (const path of ["/c/sunrise", "/c/sunrise/patients", "/c/sunrise/conversations"]) {
    await page.goto(path);
    await expect(page.getByText("This page could not be found")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Sara Khan");
  }
  const res = await page.request.get("/c/sunrise/patients/00000000-0000-4000-8000-000000000031/export");
  expect(res.status()).toBe(404);
});

test("a new clinic is previewed as typed, then starts its launch path", async ({ page }) => {
  await open(page, "/admin/clinics/new");
  await page.getByLabel("Clinic name").fill("Rocket Test Clinic");
  await page.getByLabel(/Web address/).fill("rocket-test");
  await expect(page.getByRole("complementary", { name: "Preview" })).toContainText("Rocket Test Clinic");
  await expect(page.getByRole("complementary", { name: "Preview" })).toContainText("/c/rocket-test");
  await page.getByLabel("Login email").fill("rocket@test.example");
  await page.getByRole("button", { name: "Create clinic and send invite" }).click();
  await page.waitForURL(/\/admin\/clinics\/[0-9a-f-]{36}$/);
  const path = page.getByRole("region", { name: "Launch path" });
  await expect(path).toContainText("0 of 4 done");

  for (const purpose of ["reminder", "waitlist_offer", "staff_booking_confirm"]) {
    const form = page.getByRole("group", { name: purpose });
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Approved", { exact: true })).toBeVisible();
  }
  await expect(path).toContainText("1 of 4 done");
  await expect(page.getByLabel("Callback URL")).toHaveValue(/\/api\/whatsapp\/webhook$/);
});

test("a future price is marked scheduled and does not replace today's", async ({ page }) => {
  await open(page, "/admin/rates");
  const tile = page.getByRole("region", { name: "Utility" });
  await expect(tile).toContainText("$0.022");
  await page.getByLabel("Category").selectOption("utility");
  await page.getByLabel("USD per message").fill("0.09");
  await page.getByLabel("From").fill("2035-01-01");
  await page.getByRole("button", { name: "Save rate" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "0.09" })).toContainText("Scheduled");
  await expect(tile).toContainText("$0.022");
});

test("no screen calls anything a demo", async ({ page }) => {
  await open(page);
  const sunrise = "/admin/clinics/00000000-0000-4000-8000-000000000001";
  for (const path of ["/admin", "/admin/clinics/new", "/admin/rates", sunrise]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
    await expect(page.locator("body"), path).not.toContainText(/demo/i);
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise/);
  for (const path of ["", "/settings", "/simulator", "/usage"]) {
    await page.goto(`/c/sunrise${path}`);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.locator("body"), `/c/sunrise${path}`).not.toContainText(/demo mode|in demo|for demo|demo version/i);
  }
});

test("fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const path of ["/admin", "/admin/clinics/new", "/admin/rates", "/admin/clinics/00000000-0000-4000-8000-000000000001"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
    await page.waitForTimeout(900);
    expect(await sideways(page), path).toBeLessThanOrEqual(0);
  }
});
