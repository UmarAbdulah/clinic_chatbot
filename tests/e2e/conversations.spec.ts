import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-0000000006${String(n).padStart(2, "0")}`;

/** One person waiting for a reply (wrote 2 hours ago), one whose 24 hours are over. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  for (const [n, name, hours, waiting, words] of [[1, "Ines Waiting", 2, true, "Is parking free?"], [2, "Ola Oldchat", 40, false, "Thanks, bye"]] as const) {
    await sql`insert into contacts (id, clinic_id, phone, is_simulator) values (${id(n)}, ${CLINIC}, ${"+4477009006" + n + "0"}, true) on conflict do nothing`;
    await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(n + 10)}, ${CLINIC}, ${id(n)}, ${name}) on conflict do nothing`;
    const at = new Date(Date.now() - hours * 3600_000);
    await sql`insert into conversations (clinic_id, contact_id, needs_staff, last_inbound_at) values (${CLINIC}, ${id(n)}, ${waiting}, ${at}) on conflict do nothing`;
    await sql`insert into messages (clinic_id, contact_id, direction, channel, type, body, created_at)
      values (${CLINIC}, ${id(n)}, 'in', 'simulator', 'text', ${sql.json({ kind: "text", text: words })}, ${at})`;
  }
  await sql.end();
});

async function open(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@sunrise.test");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
  await page.goto("/c/sunrise/conversations");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const chats = (page: Page) => page.getByRole("list", { name: "Chats" });

test("the list previews each chat and can be narrowed down", async ({ page }) => {
  await open(page);
  await expect(chats(page).getByRole("link", { name: /Ines Waiting/ })).toContainText("Is parking free?");
  await page.getByRole("searchbox", { name: "Search chats" }).fill("oldch");
  await expect(chats(page).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search chats" }).fill("");
  await page.getByRole("button", { name: /Needs reply/ }).click();
  await expect(chats(page)).toContainText("Ines Waiting");
  await expect(chats(page)).not.toContainText("Ola Oldchat");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a waiting patient is answered and handed back to the assistant", async ({ page }) => {
  await open(page);
  await page.getByRole("region", { name: "Waiting room" }).getByRole("link", { name: /Ines Waiting/ }).click();
  await expect(page.getByTestId("reply-window")).toContainText("left");
  const box = page.getByRole("textbox", { name: "Reply" });
  await page.getByRole("button", { name: "We’ll call you" }).click();
  await expect(box).toHaveValue(/call you/);
  await box.fill("Yes, parking is free.");
  await box.press("Enter");
  await expect(page.getByTestId("thread").getByText("Yes, parking is free.")).toBeVisible();
  await page.getByRole("button", { name: /hand back to assistant/i }).click();
  await expect(page.getByRole("button", { name: /hand back to assistant/i })).toHaveCount(0);
});

test("after 24 hours the reply box is replaced by the reason", async ({ page }) => {
  await open(page);
  await chats(page).getByRole("link", { name: /Ola Oldchat/ }).click();
  await expect(page.getByTestId("reply-window")).toContainText("closed");
  await expect(page.getByText("More than 24 hours have passed")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Reply" })).toHaveCount(0);
});

test("on a phone the list and the chat take turns", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await chats(page).getByRole("link", { name: /Ola Oldchat/ }).click();
  await expect(chats(page)).toBeHidden();
  await expect(page.getByTestId("thread")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "All chats" }).click();
  await expect(chats(page)).toBeVisible();
});
