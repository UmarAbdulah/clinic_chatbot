import { expect, test, type Page } from "@playwright/test";

/** Opens the newest list in the chat and picks its first row. */
async function pickFirst(page: Page, list: string) {
  const open = page.getByRole("button", { name: `☰ ${list}` }).last();
  await open.click();
  await open.locator("xpath=following-sibling::div[1]//button").first().click();
}

test("a patient books in the simulator and reception sees it", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);

  await page.getByRole("link", { name: "Simulator" }).click();
  const message = page.getByLabel("Message", { exact: true });
  await message.fill("hi");
  await message.press("Enter");
  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(page.getByText(/your name|name\?/i)).toBeVisible();
  await message.fill("Ella Test");
  await message.press("Enter");
  await pickFirst(page, "Doctors");
  await pickFirst(page, "Days");
  await pickFirst(page, "Times");
  await expect(page.getByText(/Booked: Ella Test/)).toBeVisible();

  await page.getByRole("link", { name: "Calendar" }).click();
  await page.getByRole("link", { name: "Week", exact: true }).click();
  // The first free day can fall in the next week.
  const booking = page.getByRole("main").getByRole("button", { name: /^Ella Test,/ });
  await expect(page.getByText(/Week of/)).toBeVisible();
  if (!(await booking.count())) await page.getByRole("link", { name: "Later" }).click();
  await expect(booking.first()).toBeVisible();
});
