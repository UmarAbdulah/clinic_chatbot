import { expect, test, type Page } from "@playwright/test";

const email = (page: Page) => page.getByLabel("Email", { exact: true });
const password = (page: Page) => page.getByLabel("Password", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Sign in to your account" });

async function signIn(page: Page, remember: boolean) {
  await page.goto("/login");
  await email(page).fill("owner@sunrise.test");
  await password(page).fill("demo1234");
  await page.getByLabel("Remember me").setChecked(remember);
  await submit(page).click();
  await page.waitForURL(/\/c\/sunrise$/);
  return (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
}

test("password can be shown, and a wrong password keeps the email", async ({ page }) => {
  await page.goto("/login");
  await password(page).fill("wrong-password");
  await expect(password(page)).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password(page)).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password(page)).toHaveAttribute("type", "password");

  await email(page).fill("owner@sunrise.test");
  await page.getByLabel("Remember me").uncheck();
  await submit(page).click();
  // Next adds its own empty role="alert" announcer, so match on the text.
  await expect(page.getByRole("alert").filter({ hasText: "not right" })).toBeVisible();
  await expect(email(page)).toHaveValue("owner@sunrise.test");
  await expect(page.getByLabel("Remember me")).not.toBeChecked();
});

test("each field says what is wrong before anything is sent", async ({ page }) => {
  await page.goto("/login");
  await submit(page).click();
  await expect(page.getByText("Enter your email address")).toBeVisible();
  await expect(page.getByText("Enter your password")).toBeVisible();
  await expect(email(page)).toBeFocused();
  await email(page).fill("owner");
  await submit(page).click();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(email(page)).toHaveAttribute("aria-invalid", "true");
});

test("no email link, Google button or invite hint", async ({ page }) => {
  await page.goto("/login");
  await expect(submit(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /sign-in link|google/i })).toHaveCount(0);
  await expect(page.getByText(/no account/i)).toHaveCount(0);
});

test("forgot password, privacy and terms each explain themselves", async ({ page }) => {
  await page.goto("/login");
  for (const [name, text] of [
    ["Forgot password?", "contact FloeAI"],
    ["Privacy policy", "being finalised"],
    ["Terms of service", "being finalised"],
  ]) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("dialog")).toContainText(text);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("remember me keeps the sign-in after the browser closes", async ({ page }) => {
  const cookies = await signIn(page, true);
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.every((c) => c.expires > 0)).toBe(true);
});

test("without remember me the sign-in ends with the browser session", async ({ page }) => {
  const cookies = await signIn(page, false);
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.every((c) => c.expires === -1)).toBe(true);
});

test("the heart line keeps running, and stays still for reduced motion", async ({ page }) => {
  await page.goto("/login");
  const pulse = page.getByTestId("heart-pulse");
  await expect(pulse).toBeVisible();
  expect(await pulse.evaluate((el) => el.getAnimations().map((a) => a.effect!.getComputedTiming().iterations))).toEqual([Infinity]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(pulse).toBeHidden();
});
