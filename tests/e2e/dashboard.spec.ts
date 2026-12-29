import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const CLINIC = "00000000-0000-4000-8000-000000000001";
const DOCTOR = "00000000-0000-4000-8000-000000000011"; // Dr Anita Sharma
const id = (n: number) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, "0")}`;

/** Two appointments late today and one unanswered message, so the tests don't depend on the time of day. */
test.beforeAll(async () => {
  const sql = postgres("postgres://postgres@127.0.0.1:54339/postgres", { onnotice: () => {} });
  for (const [n, name, time] of [[1, "Nina Cancel", "23:00"], [2, "Omar Arrive", "23:15"]] as const) {
    await sql`insert into contacts (id, clinic_id, phone, is_simulator) values (${id(n)}, ${CLINIC}, ${"+4477009009" + n + "0"}, true) on conflict do nothing`;
    await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(n + 10)}, ${CLINIC}, ${id(n)}, ${name}) on conflict do nothing`;
    await sql`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp)
      select ${CLINIC}, ${DOCTOR}, ${id(n + 10)}, t, t + interval '15 minutes', 'staff', false
      from (select ((now() at time zone 'Europe/London')::date + ${time}::time) at time zone 'Europe/London' as t) x
      where not exists (select 1 from appointments where patient_id = ${id(n + 10)})`;
  }
  // For the follow-up lists: one time long gone and unmarked, one late tonight with a failed reminder, one tomorrow.
  for (const [n, name, day, time] of [[4, "Paula Past", 0, "00:15"], [5, "Uma Unsure", 0, "23:30"], [6, "Theo Tomorrow", 1, "10:00"]] as const) {
    await sql`insert into contacts (id, clinic_id, phone, is_simulator) values (${id(n)}, ${CLINIC}, ${"+4477009009" + n + "0"}, true) on conflict do nothing`;
    await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(n + 10)}, ${CLINIC}, ${id(n)}, ${name}) on conflict do nothing`;
    await sql`insert into appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp)
      select ${CLINIC}, ${"00000000-0000-4000-8000-000000000012"}, ${id(n + 10)}, t, t + interval '15 minutes', 'staff', false
      from (select ((now() at time zone 'Europe/London')::date + ${day}::int + ${time}::time) at time zone 'Europe/London' as t) x
      where not exists (select 1 from appointments where patient_id = ${id(n + 10)})`;
  }
  await sql`insert into reminders (clinic_id, appointment_id, offset_minutes, send_at, status)
    select clinic_id, id, 1440, now(), 'failed' from appointments where patient_id = ${id(15)} on conflict do nothing`;
  await sql`insert into conversations (clinic_id, contact_id, needs_staff) values (${CLINIC}, ${id(1)}, true) on conflict do nothing`;
  await sql`insert into messages (clinic_id, contact_id, direction, channel, type, body)
    values (${CLINIC}, ${id(1)}, 'in', 'simulator', 'text', ${sql.json({ kind: "text", text: "Can I bring my records?" })})`;
  await sql`insert into contacts (id, clinic_id, phone, is_simulator) values (${id(3)}, ${CLINIC}, '+447700900930', true) on conflict do nothing`;
  await sql`insert into patients (id, clinic_id, contact_id, name) values (${id(13)}, ${CLINIC}, ${id(3)}, 'Wendy Wait') on conflict do nothing`;
  await sql`insert into waitlist_entries (id, clinic_id, patient_id, doctor_id) values (${id(23)}, ${CLINIC}, ${id(13)}, ${DOCTOR}) on conflict do nothing`;
  await sql.end();
});

const NAV = ["Today", "Calendar", "Shifts", "Patients", "Waitlist", "Conversations", "Simulator", "Usage", "Settings"];

async function signIn(page: Page, who = "owner") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(`${who}@sunrise.test`);
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await page.waitForURL(/\/c\/sunrise$/);
}

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, patient: string) => region(page, "Schedule").getByRole("listitem").filter({ hasText: patient });
/** The next weekday after today, when the seeded doctors work and nothing has passed yet. */
function nextWorkingDay() {
  const d = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()));
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

test("the nine tabs are in order, and the sidebar stays closed after a reload", async ({ page }) => {
  await signIn(page);
  await expect(sidebar(page).getByRole("link")).toHaveText(NAV.map((n) => new RegExp(`^${n}`)));
  // The highlight behind the open tab must not cover its name.
  const current = sidebar(page).getByText("Today", { exact: true });
  await expect.poll(() => current.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
  })).toBe(true);
  await page.getByRole("button", { name: "Close sidebar" }).click();
  await expect(sidebar(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Open sidebar" })).toBeVisible();
  await expect(sidebar(page)).toBeHidden();
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await sidebar(page).getByRole("link", { name: "Calendar" }).click();
  await page.waitForURL(/\/calendar$/);
});

test("the second login has Settings too, and can sign out from the account menu", async ({ page }) => {
  await signIn(page, "staff");
  await expect(sidebar(page).getByRole("link", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByRole("menu")).toContainText("staff@sunrise.test");
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);
});

test("on a phone the tabs are in a menu and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await signIn(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Calendar" }).click();
  await page.waitForURL(/\/calendar$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the header greets, and unanswered patients come first", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/);
  await expect(page.getByRole("main").getByText("Sunrise Clinic")).toBeVisible();
  const attention = region(page, "Needs attention");
  await expect(attention).toContainText("Nina Cancel");
  await expect(attention).toContainText("Can I bring my records?");
  await attention.getByRole("link", { name: "Open conversation with Nina Cancel" }).click();
  await page.waitForURL(/\/conversations\/.+/);
});

test("the overview, availability and automation activity are filled from real records", async ({ page }) => {
  await signIn(page);
  for (const label of ["Today’s appointments", "Confirmed", "Cancelled", "Available slots", "On the waitlist"]) {
    await expect(region(page, "Overview").getByText(label, { exact: true })).toBeVisible();
  }
  await expect(region(page, "Doctor availability")).toContainText("Dr James Carter");
  await expect(region(page, "Doctor availability")).toContainText("Next free");
  await expect(region(page, "Automation activity")).toContainText("Wendy Wait joined the waitlist");
});

test("the schedule filters, and an appointment opens its details", async ({ page }) => {
  await signIn(page);
  await expect(row(page, "Omar Arrive")).toContainText("Front desk");
  await expect(row(page, "Omar Arrive").getByTestId("status")).toHaveText("Pending");

  const doctors = page.getByRole("group", { name: "Filter by doctor" });
  const statuses = page.getByRole("group", { name: "Filter by status" });
  await doctors.getByRole("button", { name: "Carter" }).click();
  await expect(row(page, "Omar Arrive")).toHaveCount(0);
  await doctors.getByRole("button", { name: "All doctors" }).click();
  await statuses.getByRole("button", { name: "Completed" }).click();
  await expect(row(page, "Omar Arrive")).toHaveCount(0);
  await statuses.getByRole("button", { name: "All", exact: true }).click();

  await region(page, "Schedule").getByRole("button", { name: "Details for Omar Arrive" }).click();
  await expect(page.getByRole("dialog")).toContainText("GP");
  await expect(page.getByRole("dialog").getByRole("link", { name: "View patient record" })).toBeVisible();
});

test("another day shows its open times, and choosing one opens the booking form", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Next day" }).click();
  await page.waitForURL(/date=/);
  await expect(row(page, "Omar Arrive")).toHaveCount(0);
  await page.getByRole("link", { name: "Back to today" }).click();
  await expect(row(page, "Omar Arrive")).toHaveCount(1);

  await page.goto(`/c/sunrise?date=${nextWorkingDay()}`);
  await region(page, "Schedule").getByRole("button", { name: "Book 9:00 am with Dr Anita Sharma" }).click();
  await expect(page.getByRole("dialog")).toContainText("Book an appointment");
  await expect(page.getByRole("dialog").getByLabel("Time")).not.toHaveValue("");
});

test("the timeline fits a desktop screen without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // Not today: the late test appointments rightly widen today's timeline.
  await page.goto(`/c/sunrise?date=${nextWorkingDay()}`);
  const track = page.getByTestId("timeline");
  // Wait until it has sized itself to the space, or the check passes too early.
  await expect.poll(() => track.evaluate((el) => (el.firstElementChild as HTMLElement).offsetWidth - el.clientWidth)).toBe(0);
  await expect.poll(() => track.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("each doctor's day is a live line: beats open details, free time books", async ({ page }) => {
  await signIn(page);
  const lines = region(page, "Doctor availability");
  await expect(lines.getByTestId("heart-pulse")).toHaveCount(3);
  expect(await lines.getByTestId("heart-pulse").first().evaluate((el) => el.getAnimations()[0].effect!.getComputedTiming().iterations)).toBe(Infinity);
  await lines.getByRole("button", { name: /^Omar Arrive,/ }).click();
  await expect(page.getByRole("dialog")).toContainText("View patient record");
  await page.keyboard.press("Escape");

  await page.goto(`/c/sunrise?date=${nextWorkingDay()}`);
  await lines.getByRole("button", { name: "Book Dr Anita Sharma at 9:00 am" }).click();
  await expect(page.getByRole("dialog").getByLabel("Time")).not.toHaveValue("");
});

test("on a phone, attention comes before the schedule and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await signIn(page);
  const top = async (name: string) => (await region(page, name).boundingBox())!.y;
  expect(await top("Needs attention")).toBeLessThan(await top("Schedule"));
  expect(await top("Schedule")).toBeLessThan(await top("Doctor availability"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an appointment can be marked arrived, or cancelled after confirming", async ({ page }) => {
  await signIn(page);
  await row(page, "Omar Arrive").getByRole("button", { name: "Arrived" }).click();
  await expect(row(page, "Omar Arrive").getByTestId("status")).toHaveText("Completed");

  await row(page, "Nina Cancel").getByRole("button", { name: "More actions for Nina Cancel" }).click();
  await page.getByRole("menuitem", { name: "Cancel appointment" }).click();
  await expect(page.getByRole("dialog")).toContainText("tell them yourself");
  await page.getByRole("button", { name: "Keep appointment" }).click();
  await expect(row(page, "Nina Cancel").first()).toBeVisible();

  await row(page, "Nina Cancel").getByRole("button", { name: "More actions for Nina Cancel" }).click();
  await page.getByRole("menuitem", { name: "Cancel appointment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel appointment" }).click();
  await expect(row(page, "Nina Cancel").getByTestId("status")).toHaveText("Cancelled");
  await expect(page.getByRole("button", { name: "More actions for Nina Cancel" })).toHaveCount(0);
});

test("reception sees who to chase, the next patient and tomorrow, and can mark a missed time", async ({ page }) => {
  await signIn(page);
  const attention = region(page, "Needs attention");
  const list = (name: string) => attention.getByRole("group", { name });
  await expect(list("Reminder did not send")).toContainText("Uma Unsure");
  await expect(list("Not confirmed yet")).toContainText("Uma Unsure");
  await expect(page.getByTestId("day-ahead")).toContainText(/Next: .+ with Dr /);
  await expect(page.getByTestId("day-ahead")).toContainText(/Tomorrow: \d+ booked/);
  await list("Not marked yet").getByRole("button", { name: "Mark Paula Past as no-show" }).click();
  await expect(attention).not.toContainText("Paula Past");
  await expect(row(page, "Paula Past").getByTestId("status")).toHaveText("No-show");
});
