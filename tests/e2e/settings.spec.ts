import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

/** Leave no extra doctors behind for the specs that run after this one. */
test.afterAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  await sql`delete from doctors where name = 'Dr Settings Test'`;
  await sql.end();
});

async function open(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/settings");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const preview = (page: Page) => page.getByRole("complementary", { name: "Patient preview" });
const tab = (page: Page, name: string) => page.getByRole("tab", { name });

test("the phone shows clinic info as it is typed, and saving keeps only that section", async ({ page }) => {
  await open(page);
  // An edit left unsaved in another section must not be saved along with this one.
  await tab(page, "Booking rules").click();
  await page.getByLabel("Days bookable ahead", { exact: true }).fill("59");

  await tab(page, "Patient info").click();
  await page.getByLabel("Parking").fill("Free behind the clinic");
  await expect(preview(page)).toContainText("Parking: Free behind the clinic");
  await expect(preview(page)).toContainText("Not saved yet");
  await page.getByRole("button", { name: "Save patient info" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(preview(page)).not.toContainText("Not saved yet");

  await page.reload();
  await tab(page, "Patient info").click();
  await expect(page.getByLabel("Parking")).toHaveValue("Free behind the clinic");
  await tab(page, "Booking rules").click();
  await expect(page.getByLabel("Days bookable ahead", { exact: true })).not.toHaveValue("59");
});

test("reminder times are chips that show on the phone", async ({ page }) => {
  await open(page);
  await tab(page, "Booking rules").click();
  await page.getByLabel("Add a reminder, hours before").fill("48");
  await page.getByRole("button", { name: "Add reminder" }).click();
  await expect(preview(page)).toContainText("48 hours before");
  await expect(preview(page)).toContainText("this is a reminder of your appointment");
  await page.getByRole("button", { name: "Remove 48 hour reminder" }).click();
  await expect(preview(page)).not.toContainText("48 hours before");
});

test("a doctor who stops taking bookings leaves the patient's list", async ({ page }) => {
  await open(page);
  await tab(page, "Doctors").click();
  const add = page.getByRole("group", { name: "Add a doctor" });
  await add.getByLabel("Name").fill("Dr Settings Test");
  await add.getByRole("button", { name: "Add doctor" }).click();
  await expect(preview(page)).toContainText("Dr Settings Test");

  const card = page.getByRole("group", { name: "Dr Settings Test" });
  await card.locator("summary").first().click();
  await card.getByLabel("Taking bookings").selectOption("no");
  await card.getByRole("button", { name: "Save doctor" }).click();
  await expect(preview(page)).not.toContainText("Dr Settings Test");
});

test("team logins are listed and every section fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const name of ["Clinic", "Booking rules", "Patient info", "Doctors", "Team logins"]) {
    await tab(page, name).click();
    await page.waitForTimeout(700);
    expect(await sideways(page), name).toBeLessThanOrEqual(0);
  }
  await expect(page.getByRole("tabpanel")).toContainText("staff@sunrise.test");
});
