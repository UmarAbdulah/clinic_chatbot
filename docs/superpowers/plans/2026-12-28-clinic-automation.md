# FloeAI Clinic Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A multi-clinic Next.js app where patients book, confirm, cancel and join a waitlist over WhatsApp buttons (or a built-in simulator), and clinic staff manage everything from a dashboard.

**Architecture:** One Next.js App Router app. All business logic lives in plain TypeScript modules under `src/lib/` that take a Postgres transaction, so they are unit/integration tested against a real local Postgres. The bot engine returns a list of outbound messages; a channel adapter (WhatsApp Cloud API or simulator) delivers them. Supabase Auth gives the logged-in user id; data access goes through the `postgres` driver, either as the service role (webhook, cron) or impersonating the user so Supabase-style RLS applies (dashboard).

**Tech Stack:** Next.js 16 (App Router, TypeScript, `src/` dir), Tailwind CSS 4, shadcn/ui, Supabase (Postgres 16 + Auth via `@supabase/ssr`), `postgres` (porsager) driver, `date-fns` + `date-fns-tz`, Zod, Vitest, Playwright (final smoke only).

**Spec:** `docs/specs/2026-12-28-clinic-automation-design.md` — read it alongside this plan.

## Global Constraints

- English only. No AI, no free-text understanding: unrecognised text → "Please choose an option below" + main menu.
- Markets: `GB` (`Europe/London`) and `ZA` (`Africa/Johannesburg`). Phones stored E.164.
- Times shown to patients exactly like `Tue 6 Jan, 2:30 pm` (clinic timezone).
- WhatsApp limits: max 3 reply buttons per message; list max 10 rows; button title ≤ 20 chars; list row title ≤ 24 chars, row description ≤ 72 chars; body ≤ 1024 chars. Builders must truncate, never send over-limit.
- Defaults: `reminder_offsets_minutes = {1440,120}`, `waitlist_offer_cutoff_minutes = 60`, `waitlist_max_recipients = 10`, `booking_horizon_days = 14`, `slot_minutes = 15`, `message_retention_days = 365`, past-slot buffer 15 min.
- Double booking is impossible at DB level: partial unique index on `appointments(doctor_id, starts_at) where status in ('booked','confirmed')`.
- No template message is ever sent to a contact without `wa_consent = true` and `opted_out = false`.
- Every clinic table has `clinic_id` and RLS; webhook/cron use service role and always filter by `clinic_id`.
- WhatsApp access tokens encrypted with AES-256-GCM using `TOKEN_ENCRYPTION_KEY` (32-byte base64); never sent to the browser.
- Webhook verifies `X-Hub-Signature-256` (HMAC-SHA256 of raw body with `META_APP_SECRET`) and dedupes by `wa_message_id`.
- Cron route requires header `x-cron-secret: $CRON_SECRET`. Scheduler = Supabase pg_cron + pg_net every 5 minutes (documented, not run locally).
- Message cost = count of billable delivered messages × `message_rates.usd_per_message` for the clinic's country and category. Seed rates: GB utility/service `0.0220`, ZA utility/service `0.0095`.
- Deploy targets: Supabase region London (eu-west-2), Vercel functions `lhr1`.
- Losing waitlist recipients are not messaged proactively.
- Reply/button ids use the scheme in Task 6 (`menu:book`, `time:<iso>`, …); every id is re-validated on receipt.

## Review Focus

1. **UK clock-change days** (last Sunday of March/October): slots on those days must be correct local times, no missing/duplicated hour slots shown as wrong times. → test in Task 4.
2. **Stale taps**: patient taps an old time/day/offer button (slot now past, taken, or flow moved on) — must re-validate and answer sensibly, never book a past or taken slot. → tests in Task 7 and Task 10.
3. **Long names**: doctor/patient/clinic names longer than WhatsApp title limits — must be truncated, not rejected by Meta. → test in Task 6.
4. **Duplicate deliveries**: Meta retries the same webhook, or patient taps YES / Confirm twice — exactly one appointment, one confirmation. → tests in Task 10 and Task 12.
5. **No consent / opted out / deleted patient**: reminders, offers and staff-booking confirms must skip them silently. → tests in Task 9, Task 10, Task 16.

---

## File Structure

```
supabase/migrations/0001_schema.sql      tables, indexes, enums
supabase/migrations/0002_rls.sql         RLS policies + helper fns
supabase/seed.sql                        demo Sunrise Clinic, rates
supabase/cron.sql                        pg_cron schedule (deploy only)
tests/setup/pg.ts                        throwaway Postgres cluster for tests
tests/setup/auth-stub.sql                auth schema/roles stub for plain Postgres
tests/factories.ts                       insert helpers for tests
src/lib/env.ts                           zod-validated env
src/lib/db.ts                            sql client, asService, asUser
src/lib/crypto.ts                        encrypt/decrypt tokens, HMAC verify
src/lib/time.ts                          tz helpers, formatSlot
src/lib/slots.ts                         slot engine (pure)
src/lib/repo/*.ts                        small typed query helpers per table
src/lib/booking.ts                       book / cancel / reschedule
src/lib/bot/types.ts                     Inbound, Outbound, ids
src/lib/bot/ui.ts                        builders that enforce WA limits
src/lib/bot/engine.ts                    handleInbound dispatcher
src/lib/bot/flows/*.ts                   menu, booking, appointments, info, optout
src/lib/reminders.ts                     schedule + send due
src/lib/waitlist.ts                      join, createOffer, claim, expire
src/lib/channels/types.ts                Channel interface
src/lib/channels/deliver.ts              deliver + record messages
src/lib/channels/whatsapp.ts             Cloud API sender
src/lib/channels/simulator.ts            simulator sender
src/lib/cost.ts                          usage + cost calc
src/lib/privacy.ts                       export, delete, retention, audit
src/app/api/whatsapp/webhook/route.ts
src/app/api/cron/tick/route.ts
src/app/api/simulator/route.ts
src/app/(auth)/login/page.tsx
src/app/(clinic)/c/[slug]/...            dashboard pages
src/app/(admin)/admin/...                FloeAI admin pages
docs/deploy.md, docs/whatsapp-templates.md, docs/dpa-template.md, docs/privacy-notice.md
```

---

### Task 1: Project scaffold, env, test Postgres harness

**Files:**
- Create: Next app at repo root (`npx create-next-app@16 . --ts --tailwind --app --src-dir --eslint --use-npm --no-turbopack --import-alias "@/*"`), `vitest.config.ts`, `src/lib/env.ts`, `tests/setup/pg.ts`, `tests/setup/auth-stub.sql`, `.env.example`
- Test: `tests/setup/pg.test.ts`

**Interfaces:**
- Produces: `env` object (`DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL`); `startTestDb(): Promise<{url: string, stop(): Promise<void>}>` — initdb into a tmp dir with `/usr/lib/postgresql/16/bin`, random port, applies `auth-stub.sql` then every file in `supabase/migrations` in order; `resetTestDb(url)` truncates all public tables.
- `auth-stub.sql` creates roles `anon`, `authenticated`, `service_role` (bypassrls), schema `auth`, table `auth.users(id uuid pk, email text)`, function `auth.uid()` returning `nullif(current_setting('request.jwt.claim.sub', true),'')::uuid` — same contract as Supabase.

- [ ] **Step 1:** Scaffold app, add deps: `postgres date-fns date-fns-tz zod @supabase/ssr @supabase/supabase-js`, dev: `vitest @vitest/coverage-v8`. Add scripts `test`, `test:watch`, `typecheck`.
- [ ] **Step 2: Write failing test** `tests/setup/pg.test.ts`: `startTestDb()` returns a url; `select auth.uid()` with `set local request.jwt.claim.sub = '<uuid>'` returns that uuid.
- [ ] **Step 3:** Run `npx vitest run tests/setup` → FAIL (module missing).
- [ ] **Step 4:** Implement `pg.ts`, `auth-stub.sql`, `env.ts` (zod; in tests allow missing values via `NODE_ENV=test` defaults). Vitest `globalSetup` starts one cluster per run and exposes `process.env.DATABASE_URL`.
- [ ] **Step 5:** Run `npx vitest run tests/setup` → PASS. Run `npm run build` → succeeds.
- [ ] **Step 6:** Commit `chore: scaffold next app, env, test postgres harness`.

### Task 2: Database schema, RLS and data-access helpers

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `supabase/migrations/0002_rls.sql`, `src/lib/db.ts`, `tests/factories.ts`
- Test: `tests/db/schema.test.ts`, `tests/db/rls.test.ts`

**Interfaces:**
- Consumes: `startTestDb`, `auth-stub.sql` (Task 1).
- Produces:
  - Tables exactly as spec §8.2 (`clinics`, `clinic_members`, `platform_admins`, `doctors`, `doctor_hours`, `doctor_time_off`, `contacts`, `patients`, `appointments`, `waitlist_entries`, `slot_offers`, `slot_offer_recipients`, `reminders`, `conversations`, `messages`, `wa_templates`, `message_rates`, `audit_log`), uuid pks `default gen_random_uuid()`, `created_at timestamptz default now()`. Add to `clinics`: `waitlist_max_recipients int default 10`. Text enums as `check` constraints.
  - Unique: `contacts(clinic_id, phone)`, `messages(wa_message_id)` (where not null), `reminders(appointment_id, offset_minutes)`, `conversations(clinic_id, contact_id)`, `slot_offer_recipients(offer_id, contact_id)`, partial unique `appointments_no_double_booking`.
  - `0002_rls.sql`: SQL fns `is_clinic_member(cid uuid) returns bool`, `is_platform_admin() returns bool` (security definer); enable RLS on all tables; policy: member of `clinic_id` or platform admin can select/insert/update/delete; `clinics` by `id`; `message_rates` readable by authenticated, writable by platform admin.
  - `src/lib/db.ts`: `export const sql`; `type Tx = postgres.TransactionSql`; `asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T>` (transaction, `set local role service_role`); `asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>` (transaction, `set local role authenticated`, `set_config('request.jwt.claim.sub', userId, true)`).
  - `tests/factories.ts`: `makeClinic(tx, overrides?)`, `makeDoctor(tx, clinicId, overrides?)` (adds Mon–Fri 09:00–17:00 hours by default), `makeContact(tx, clinicId, overrides?)` (consent true by default), `makePatient(tx, contactId, overrides?)`, `makeUser(tx, email)`, `makeMember(tx, userId, clinicId, role)`. Each returns the inserted row.

- [ ] **Step 1: Write failing tests**
  - `schema.test.ts › rejects double booking`: two `booked` appointments same doctor/starts_at → second insert throws code `23505`; a `cancelled` + a `booked` at same time → both succeed.
  - `schema.test.ts › contact phone unique per clinic`: same phone in two clinics OK, twice in one clinic throws `23505`.
  - `rls.test.ts › member sees only own clinic`: clinics A, B with a patient each; `asUser(memberOfA)` selecting `patients` returns 1 row (A's); updating B's patient affects 0 rows.
  - `rls.test.ts › platform admin sees all`: returns both.
  - `rls.test.ts › non-member sees nothing`.
- [ ] **Step 2:** `npx vitest run tests/db` → FAIL.
- [ ] **Step 3:** Write migrations, `db.ts`, factories.
- [ ] **Step 4:** `npx vitest run tests/db` → PASS.
- [ ] **Step 5:** Commit `feat(db): schema, rls, db helpers`.

### Task 3: Crypto helpers

**Files:** Create `src/lib/crypto.ts`; Test `tests/lib/crypto.test.ts`

**Interfaces:**
- Produces: `encryptSecret(plain: string): string` (format `v1:<iv b64>:<tag b64>:<cipher b64>`), `decryptSecret(enc: string): string`, `verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean` (timing-safe compare, expects `sha256=<hex>`).

- [ ] **Step 1: Failing tests:** round-trip; tampered cipher throws; signature valid → true; wrong secret → false; missing/malformed header → false.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `node:crypto`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: token encryption and meta signature check`.

### Task 4: Time helpers and slot engine

**Files:** Create `src/lib/time.ts`, `src/lib/slots.ts`; Test `tests/lib/time.test.ts`, `tests/lib/slots.test.ts`

**Interfaces:**
- Produces:
  - `formatSlot(at: Date, tz: string): string` → `Tue 6 Jan, 2:30 pm` (`EEE d MMM, h:mm a` lower-cased am/pm).
  - `formatSlotParts(at: Date, tz: string): {day: string, time: string}` → `{day: 'Tue 5 Jan', time: '2:30 pm'}` (used as template params).
  - `formatDay(date: string /*YYYY-MM-DD*/, tz: string, now: Date): string` → `Today`, `Tomorrow`, else `Thu 8 Jan`.
  - `localDate(at: Date, tz: string): string` (YYYY-MM-DD).
  - `type HoursRow = { weekday: number /*0=Sun*/, start: string /*HH:mm*/, end: string }`, `type Range = { start: Date, end: Date }`.
  - `getFreeSlots(i: { date: string, tz: string, hours: HoursRow[], timeOff: Range[], booked: Date[], slotMinutes: number, now: Date, horizonDays: number }): Date[]` — sorted UTC instants.
  - `getDaysWithSlots(i: Omit<SlotInput,'date'> & { limit: number }): string[]` — next dates (from today in tz) within horizon that have ≥1 slot, up to `limit`.
  - Rules: slot start ≥ `now + 15min`; slot must fit fully inside an hours row; any overlap with time off or a booked start removes it; date beyond `today + horizonDays` → `[]`.

- [ ] **Step 1: Failing tests** (`slots.test.ts`, tz `Europe/London`, `now = 2027-01-04T08:00Z` Monday):
  - Mon 09:00–10:00, 15 min → 4 slots 09:00, 09:15, 09:30, 09:45 local.
  - split shift 09–10 + 14–15 → 8 slots.
  - booked 09:15 → 3 slots.
  - time off 09:20–09:40 → removes 09:15 and 09:30.
  - `now = 09:05 local` → first slot 09:30 (15 min buffer).
  - date > horizon → `[]`; Sunday with no hours → `[]`.
  - **DST (Review Focus 1):** `2027-03-28` (UK spring forward) hours 00:00–04:00 → no slot at 01:xx local, and 03:00 local = `02:00Z`; `2027-10-31` hours 00:00–03:00 → slots are unique instants, none duplicated.
  - `Africa/Johannesburg` 09:00 local = `07:00Z`.
  - `getDaysWithSlots` skips weekend, respects `limit`.
  - `time.test.ts`: `formatSlot(2027-01-05T14:30Z,'Europe/London') === 'Tue 5 Jan, 2:30 pm'`; `formatDay` Today/Tomorrow.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `date-fns-tz` (`fromZonedTime`, `toZonedTime`, `formatInTimeZone`). Skip non-existent local times; dedupe instants. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: slot engine with timezone/DST handling`.

### Task 5: Booking service

**Files:** Create `src/lib/repo/clinics.ts`, `src/lib/repo/doctors.ts`, `src/lib/booking.ts`; Test `tests/lib/booking.test.ts`

**Interfaces:**
- Consumes: `Tx`, factories, `getFreeSlots`.
- Produces:
  - `getClinic(tx, id): Promise<Clinic>`, `getClinicByPhoneNumberId(tx, phoneNumberId): Promise<Clinic | null>`, `getClinicBySlug(tx, slug)`; `type Clinic` mirrors the table (token kept encrypted).
  - `listActiveDoctors(tx, clinicId): Promise<Doctor[]>`, `getDoctorAvailabilityInput(tx, doctorId): Promise<{hours: HoursRow[], timeOff: Range[], booked: Date[], slotMinutes: number}>`.
  - `freeSlotsFor(tx, clinic: Clinic, doctor: {id: string} | {any: true, specialty?: string}, date: string, now: Date): Promise<{doctorId: string, at: Date}[]>` — for "any", union across active doctors (filtered by specialty when given), earliest-created doctor wins per instant.
  - `bookAppointment(tx, a: {clinicId, doctorId, patientId, startsAt: Date, source: 'whatsapp'|'staff'|'waitlist'|'simulator', sendWhatsapp: boolean, now: Date}): Promise<{ok: true, appointmentId: string} | {ok: false, reason: 'slot_taken' | 'not_available'}>` — checks the instant is in `freeSlotsFor` (else `not_available`), inserts inside a savepoint; unique violation → `slot_taken`. On success calls `scheduleReminders` (Task 9 — until then a no-op hook `onBooked` exported from `booking.ts` that Task 9 fills).
  - `cancelAppointment(tx, a: {appointmentId, by: 'patient'|'staff', now: Date}): Promise<{cancelled: boolean}>` — only from booked/confirmed; marks reminders `skipped`; calls hook `onSlotFreed(tx, {clinicId, doctorId, startsAt}, now)` (Task 10 fills).
  - `rescheduleAppointment(tx, a: {appointmentId, newDoctorId, newStartsAt, now}): Promise<{ok: true, appointmentId} | {ok: false, reason}>` — books new first, then cancels old.
  - `setAppointmentStatus(tx, id, status: 'confirmed'|'completed'|'no_show')`.

- [ ] **Step 1: Failing tests:** book free slot → ok; same slot again → `slot_taken`; past slot → `not_available`; slot during time off → `not_available`; cancel → status `cancelled`, hook called once with right slot; cancel twice → second `{cancelled:false}`; reschedule → old cancelled, new booked; reschedule into taken slot → old untouched; `freeSlotsFor('any')` merges two doctors.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: booking service`.

### Task 6: Bot types, id scheme and WhatsApp-safe UI builders

**Files:** Create `src/lib/bot/types.ts`, `src/lib/bot/ui.ts`; Test `tests/bot/ui.test.ts`

**Interfaces:**
- Produces:
  - `type Inbound = {kind: 'text', text: string} | {kind: 'reply', id: string}`
  - `type Outbound = {kind: 'text', body: string} | {kind: 'buttons', body: string, buttons: Btn[]} | {kind: 'list', body: string, buttonText: string, rows: Row[]} | {kind: 'template', purpose: 'reminder'|'waitlist_offer'|'staff_booking_confirm', params: string[], buttons: Btn[]}`; `Btn = {id, title}`; `Row = {id, title, description?}`.
  - Reply ids: `menu:book`, `menu:mine`, `menu:info`, `menu:staff`, `pat:<patientId>`, `pat:new`, `rel:<relation>`, `doc:<doctorId|any>`, `doc:any:<specialty>`, `docpage:<n>`, `spec:<specialty>`, `specpage:<n>`, `day:<YYYY-MM-DD>`, `time:<doctorId>:<epochMs>`, `more:<epochMs>`, `wl:join`, `appt:<id>`, `appt:cancel:<id>`, `appt:resched:<id>`, `rem:confirm:<id>`, `rem:cancel:<id>`, `rem:resched:<id>`, `offer:yes:<offerId>`, `back`. `parseId(id: string): ParsedId` (discriminated union) and `makeId(p: ParsedId): string`.
  - Builders: `text(body)`, `buttons(body, btns)` (throws if > 3 buttons; truncates titles to 20 with `…`), `list(body, buttonText, rows)` (throws if > 10 rows; truncates title 24 / description 72), all bodies truncated to 1024. `mainMenu(clinicName): Outbound` = buttons `Book appointment`, `My appointments`, `Clinic info` (Talk to reception lives as row on info screen — see Task 8).

- [ ] **Step 1: Failing tests:** parse/make round trip for every id kind; unknown id → `{type:'unknown'}`; **Review Focus 3:** doctor named `Dr Alexandria Montgomery-Fitzwilliam` in a list row → title length ≤ 24 ending `…`; button title of 30 chars → ≤ 20; 4 buttons throws; 11 rows throws.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(bot): types, id scheme, safe builders`.

### Task 7: Bot engine — menu and booking flow

**Files:** Create `src/lib/repo/contacts.ts`, `src/lib/repo/conversations.ts`, `src/lib/bot/engine.ts`, `src/lib/bot/flows/menu.ts`, `src/lib/bot/flows/booking.ts`; Test `tests/bot/booking-flow.test.ts`

**Interfaces:**
- Consumes: Task 5 booking/clinic/doctor fns, Task 6 builders/ids, `formatSlot`, `formatDay`.
- Produces:
  - `upsertContactOnInbound(tx, clinicId, phone, displayName?, isSimulator): Promise<Contact>` — new contact gets `wa_consent=true, source='inbound_message'`.
  - `getConversation(tx, clinicId, contactId): Promise<Conversation>` (creates if missing), `saveState(tx, id, state: BotState)`, `touchInbound(tx, id, now)`.
  - `type BotState = {step: 'idle'|'ask_name'|'ask_other_name'|'ask_relation'|'pick_patient'|'pick_specialty'|'pick_doctor'|'pick_day'|'pick_time', patientId?, pendingName?, doctor?: {id: string} | {any: true, specialty?: string}, specialty?: string, date?, reschedulingId?}`
  - `handleInbound(tx, ctx: {clinic: Clinic, phone: string, displayName?: string, channel: 'whatsapp'|'simulator', now: Date}, msg: Inbound): Promise<Outbound[]>` — order: upsert contact → touch inbound → if `needs_staff` return `[]` → keywords (Task 8) → if `reply` dispatch by parsed id → else if step expects text (`ask_name`, `ask_other_name`) handle → else `[text('Please choose an option below'), mainMenu]`.
  - Flow (copy fixed here):
    - `menu:book`: 0 patients → step `ask_name`, `text("What's the patient's full name?")`; 1 patient → go to doctor; >1 → list "Who is this appointment for?" rows each patient + `Someone else`.
    - name text → create patient relation `self` (first) → doctor step. `pat:new` → `ask_other_name` → then `list("How are they related to you?", rows parent/child/spouse/other)` → `rel:*` creates patient.
    - Doctor step: 1 active doctor → skip; ≤ 9 doctors → list "Choose a doctor" rows doctors (title name, description specialty) + `Any doctor`.
      > 9 doctors: if ≥ 2 distinct specialties and each has ≤ 9 doctors → first list "What do you need?" rows one per specialty (`spec:<name>`, max 9) + `Any doctor`, then doctor list filtered to that specialty (+ `Any {specialty}` = `doc:any:<specialty>`). Otherwise paginate: 8 doctors + `Any doctor` + `More doctors` (`docpage:<n>`); last page has no More row. If > 9 specialties, paginate specialties the same way (`specpage:<n>`).
    - Day step: `getDaysWithSlots` limit 10 → list "Choose a day" rows `formatDay`; none → buttons "Sorry, no times are available in the next {horizon} days." `Join waitlist` (`wl:join`) / `Main menu`(`back`).
    - Time step: list "Choose a time on {day}" up to 9 times + `Later times` row (`more:<lastEpoch>`) if more exist.
    - `time:*` → re-validate state + `bookAppointment`; ok → `buttons("✅ Booked: {patient} with {doctor}, {formatSlot}.\n{clinic address}", [Cancel, Reschedule])` with ids `appt:cancel:<id>`, `appt:resched:<id>`, state → idle; `slot_taken`/`not_available` → `text("Sorry, that time was just taken.")` + fresh time list.

- [ ] **Step 1: Failing tests** (seed clinic London, 2 doctors, `now` fixed Monday 08:00Z; helper `send(text|replyId)` returns outbounds):
  - first `hi` → main menu buttons exactly `Book appointment`, `My appointments`, `Clinic info`.
  - new contact `menu:book` → asks name; reply `Sara Khan` → doctor list with 3 rows (2 doctors + Any doctor).
  - pick doctor → day list first row `Today`; pick day → time list ≤ 10 rows; pick time → one appointment row in DB, reply text contains `Booked: Sara Khan` and `formatSlot` value.
  - clinic with 1 doctor → doctor step skipped (day list follows patient step).
  - clinic with 12 doctors, one specialty → page 1 has 10 rows (8 doctors + Any + More doctors); `docpage:2` → 4 doctors + Any, no More row.
  - clinic with 12 doctors across GP/Dentist/Physio → first list shows 3 specialties + Any doctor; `spec:Dentist` → only dentists + `Any Dentist`; `doc:any:Dentist` → day list only uses dentists' slots.
  - returning contact with 2 patients → patient list has 3 rows incl. `Someone else`; `pat:new` → name → relation list → `rel:child` → patient created with relation `child`.
  - unknown text mid-flow at `pick_day` → "Please choose an option below" + menu.
  - **Review Focus 2:** replay a `time:` id for a slot booked by someone else → "just taken" + new list, no second appointment; replay a `time:` id whose instant is now in the past (advance `now`) → same "just taken" path; replay `day:` id from yesterday → fresh day list.
  - no free slots → waitlist button offered.
  - `needs_staff = true` → `[]`.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(bot): menu and booking flow`.

### Task 8: Bot engine — my appointments, cancel/reschedule, info, reception, keywords

**Files:** Create `src/lib/bot/flows/appointments.ts`, `src/lib/bot/flows/info.ts`, `src/lib/bot/flows/keywords.ts`; Modify `src/lib/bot/engine.ts`; Test `tests/bot/other-flows.test.ts`

**Interfaces:**
- Consumes: Tasks 5–7.
- Produces (behaviour + copy):
  - `menu:mine`: none → `text("You have no upcoming appointments.")` + menu; else list "Your upcoming appointments" rows `"{patient} · {formatSlot}"` (title) / doctor (description) → `appt:<id>` → buttons `"{patient} with {doctor}, {slot}"` [`Cancel`, `Reschedule`, `Back`].
  - `appt:cancel:<id>` / `rem:cancel:<id>`: must belong to this contact; `cancelAppointment` → `text("Cancelled. We hope to see you another time.")` + menu; already cancelled → `text("This appointment is already cancelled.")`.
  - `appt:resched:<id>` / `rem:resched:<id>`: state `reschedulingId`, jump to day step for same doctor; on `time:` uses `rescheduleAppointment`; confirmation text starts `✅ Moved:`.
  - `rem:confirm:<id>` → status confirmed → `text("Thanks, see you {slot}.")`; second tap → same reply, no change.
  - `menu:info` → `list` body built from `clinic.info` (address, opening hours, phone, parking, fees) with rows `Book appointment` (`menu:book`) and `Talk to reception` (`menu:staff`).
  - `menu:staff` → `needs_staff = true`, `text("Thanks — someone from reception will reply here shortly.")`.
  - Keywords (trim, case-insensitive, whole message): `hi|hello|menu|start` → (start also sets `opted_out=false`, `wa_consent=true`) menu; `stop|unsubscribe` → `opted_out=true`, `text("You won't get any more messages from {clinic}. Reply START to turn them back on.")`; `cancel` → behaves as `menu:mine`.
  - Any id referencing another contact's appointment → treated as unknown (menu).

- [ ] **Step 1: Failing tests:** each bullet above; cancel by another contact's id → menu, appointment unchanged; confirm twice → status confirmed, two identical replies; `STOP` then reminder-eligible check (`contacts.opted_out = true`); reschedule keeps exactly one active appointment.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(bot): appointments, info, reception, keywords`.

### Task 9: Reminders

**Files:** Create `src/lib/reminders.ts`; Modify `src/lib/booking.ts` (wire `onBooked`); Test `tests/lib/reminders.test.ts`

**Interfaces:**
- Consumes: booking hooks, `deliver` (Task 11 — tests use a fake `Channel` recording sends).
- Produces:
  - `scheduleReminders(tx, appointmentId, now): Promise<number>` — one `pending` row per clinic offset where `starts_at - offset > now`, only if `appointments.send_whatsapp` and contact consented & not opted out.
  - `sendDueReminders(now: Date, channelFor: (clinic: Clinic) => Channel, opts?: {clinicId?: string, simulatorForceAll?: boolean}): Promise<{sent: number, skipped: number}>` — selects `pending` with `send_at <= now` (or, with `simulatorForceAll`, every pending reminder of that clinic's simulator contacts) `for update skip locked`; skips (status `skipped`) if appointment not booked/confirmed, contact opted out/no consent, or patient deleted; else sends template `reminder` params `[patientName, doctorName, day, time]` (from `formatSlotParts`) buttons `Confirm`/`Cancel`/`Reschedule` (`rem:*:<id>`), marks `sent`; send error → `failed`.

- [ ] **Step 1: Failing tests:** booking 3 days ahead → 2 reminders; booking 1 h ahead → 0 (both send times already past); booking 5 h ahead → 1 (only the 2 h one); `sendDueReminders` at due time sends 1, second call sends 0; **Review Focus 5:** opted-out contact → skipped, no send; `send_whatsapp=false` → none scheduled; cancelled appointment → skipped.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: reminders`.

### Task 10: Smart waitlist

**Files:** Create `src/lib/waitlist.ts`; Modify `src/lib/booking.ts` (wire `onSlotFreed`), `src/lib/bot/flows/booking.ts` (`wl:join`, `wl:otherday`), `src/lib/bot/engine.ts` (`offer:yes`); Test `tests/lib/waitlist.test.ts`

**Interfaces:**
- Produces:
  - `joinWaitlist(tx, {clinicId, patientId, doctorId: string|null, preferredDate: string|null}): Promise<string>`; bot `wl:join` → joins with current state's doctor (null if any) and date (null if none chosen) → `text("You're on the waitlist. We'll message you if a time opens up.")`.
  - `createOfferForSlot(tx, slot: {clinicId, doctorId, startsAt}, now): Promise<{offerId: string, recipients: {contactId, waitlistEntryId}[]} | null>` — null if `startsAt - now <= cutoff` or no matching consenting entries; max `waitlist_max_recipients`, oldest first, one per contact.
  - `onSlotFreed` sends `waitlist_offer` template params `[doctorName, day, time]` (from `formatSlotParts`) button `YES, book it` (`offer:yes:<offerId>`) — sending happens after the transaction commits (collect outbounds, deliver in caller).
  - `claimOffer(offerId, contactId, now): Promise<{status: 'booked', appointmentId} | {status: 'already_yours', appointmentId} | {status: 'taken'} | {status: 'expired'} | {status: 'not_recipient'}>` — own transaction; `select … for update` on offer; book via `bookAppointment` source `waitlist` for the entry's patient; marks offer `claimed`, entry `fulfilled`, recipient `response='yes'`; winner tapping again → `already_yours`; others → `taken` and recipient `response='late'`.
  - Replies: booked → `✅ Booked: …` (same as Task 7); already_yours → `text("You're already booked for this time.")`; taken → `text("Sorry, this slot has been taken. You're still on the waitlist.")`; expired → `text("Sorry, this offer has expired.")`; not_recipient → main menu.
  - `expireOffers(now): Promise<number>` — open offers with `starts_at - cutoff <= now` → `expired`.

- [ ] **Step 1: Failing tests:** cancel slot 1 day ahead with 3 waiting → offer to 3; cancel slot 30 min ahead → no offer; opted-out waiter excluded (**Review Focus 5**); **race (Review Focus 4):** two contacts `claimOffer` concurrently via `Promise.all` on separate connections → exactly one `booked`, one `taken`, one appointment row; winner taps YES twice → second returns `already_yours`, appointment count 1; non-recipient → `not_recipient`; `expireOffers` after cutoff → offer expired and claim → `expired`; cap of 10 recipients with 12 waiting.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: smart waitlist with race-safe claim`.

### Task 11: Channels — delivery, WhatsApp Cloud API, simulator

**Files:** Create `src/lib/channels/types.ts`, `src/lib/channels/deliver.ts`, `src/lib/channels/whatsapp.ts`, `src/lib/channels/simulator.ts`, `src/lib/repo/messages.ts`, `src/lib/repo/templates.ts`; Test `tests/channels/whatsapp.test.ts`, `tests/channels/deliver.test.ts`

**Interfaces:**
- Produces:
  - `interface Channel { kind: 'whatsapp'|'simulator'; send(to: string, out: Outbound): Promise<{messageId: string}> }`
  - `channelFor(clinic: Clinic): Channel` — `simulator` mode → simulator channel (messageId `sim_<uuid>`, nothing external); `whatsapp` → `whatsappChannel({phoneNumberId, token: decryptSecret(...), templates})`.
  - `whatsappChannel(...)` → `POST https://graph.facebook.com/v23.0/{phoneNumberId}/messages` with JSON mapping: text → `type:text`; buttons → `type:interactive, interactive.type:button`; list → `interactive.type:list` with one section `Options`; template → `type:template` with the clinic's approved template name for that purpose, language `en_GB` for GB / `en` for ZA, body params, quick-reply button payloads = btn ids. Non-2xx → throws `WhatsAppError {status, code, message}`; code 190 → mark clinic `wa_token_invalid = true` (add column in a new migration `0003_wa_token_flag.sql`).
  - `deliver(tx, clinic, contact, outs: Outbound[], channel): Promise<void>` — sends in order; inserts `messages` row per send (direction `out`, channel, wa_message_id, body). Template purposes without an approved template in whatsapp mode → throw `TemplateMissingError` (reminders mark `failed`).
  - `recordInbound(tx, clinicId, contactId, waMessageId, inbound, channel): Promise<boolean>` — false if `wa_message_id` already exists (dedupe).

- [ ] **Step 1: Failing tests** (mock `fetch`): text/buttons/list/template payload shapes match Meta's documented JSON (assert exact objects); 401 code 190 → throws and clinic flag set; `deliver` records one message row per outbound; `recordInbound` twice same id → second false; simulator channel never calls fetch.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: channels and message recording`.

### Task 12: WhatsApp webhook route

**Files:** Create `src/app/api/whatsapp/webhook/route.ts`, `src/lib/whatsapp/parse.ts`; Test `tests/api/webhook.test.ts`

**Interfaces:**
- Consumes: `verifyMetaSignature`, `getClinicByPhoneNumberId`, `recordInbound`, `handleInbound`, `deliver`, `channelFor`, `claimOffer`.
- Produces:
  - `GET`: `hub.mode=subscribe` and `hub.verify_token===META_VERIFY_TOKEN` → 200 body `hub.challenge`; else 403.
  - `POST`: read raw text; bad signature → 401. Parse with `parseWebhook(body): {messages: {phoneNumberId, from, name?, waMessageId, inbound: Inbound}[], statuses: {waMessageId, status, pricingCategory?, billable?}[]}` — `interactive.button_reply.id`, `interactive.list_reply.id`, `button.payload` (template quick reply) → `reply`; `text.body` → `text`; other types → `text` with empty string (falls to menu).
  - For each message: unknown clinic → skip; `recordInbound` false → skip (dedupe); `offer:yes:*` → `claimOffer` then reply; else `handleInbound` in `asService`, then `deliver` after commit. Statuses → update `messages.status`, `pricing_category`, `billable`. Always return 200 after processing (errors logged, not thrown, to stop Meta retry storms).
- Note: `export const runtime = 'nodejs'`, `preferredRegion = 'lhr1'`.

- [ ] **Step 1: Failing tests** (call route handlers directly with `Request`): verify GET ok/forbidden; POST bad signature 401; text `hi` → 200 and a menu message recorded outbound (simulate clinic in whatsapp mode with mocked fetch); **Review Focus 4:** same payload twice → only one inbound row and one outbound reply; status webhook `delivered` with `pricing.category=utility, billable=true` updates the message.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: whatsapp webhook`.

### Task 13: Cron tick, retention and privacy service

**Files:** Create `src/app/api/cron/tick/route.ts`, `src/lib/privacy.ts`, `supabase/cron.sql`; Test `tests/api/cron.test.ts`, `tests/lib/privacy.test.ts`

**Interfaces:**
- Produces:
  - `POST /api/cron/tick` (also `GET` for pg_net convenience): header check → runs `sendDueReminders`, `expireOffers`, `purgeOldMessages` → JSON `{reminders, offersExpired, purged}`; wrong secret → 401.
  - `purgeOldMessages(now): Promise<number>` — set `body = null` for messages older than clinic retention.
  - `exportPatientData(tx, patientId): Promise<{contact, patient, appointments, messages, waitlist}>`.
  - `deletePatient(tx, patientId, actorUserId): Promise<void>` — patient `name='Deleted patient'`, appointments kept (for counts) with future ones cancelled, waitlist entries cancelled, and if contact has no other patients → contact phone replaced with `deleted:<uuid>`, messages bodies nulled, opted_out true.
  - `audit(tx, {clinicId, userId, action: 'view_patient'|'export_patient'|'delete_patient'|'update_settings'|'staff_booking', target: string}): Promise<void>`.
  - `supabase/cron.sql`: `select cron.schedule('floeai-tick','*/5 * * * *', $$ select net.http_post(url:='<APP_URL>/api/cron/tick', headers:=jsonb_build_object('x-cron-secret','<CRON_SECRET>')) $$);` with placeholders documented.

- [ ] **Step 1: Failing tests:** cron 401 without secret; with secret sends due reminder (simulator clinic) and returns counts; purge nulls 400-day-old body only; export includes all 5 sections; delete then reminders for that patient skipped (**Review Focus 5**); audit row written.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: cron tick, retention, privacy`.

### Task 14: Auth, dashboard shell and simulator

**Files:** Create `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/middleware.ts`, `src/lib/auth.ts`, `src/app/(auth)/login/page.tsx`, `src/app/(clinic)/c/[slug]/layout.tsx`, `src/app/(clinic)/c/[slug]/simulator/page.tsx`, `src/app/api/simulator/route.ts`, `src/components/ui/*` (shadcn: button, input, card, table, badge, dialog, select, checkbox, tabs, sonner); Test `tests/api/simulator.test.ts`

**Interfaces:**
- Produces:
  - `requireUser(): Promise<{id, email}>` (redirects to `/login`), `requireClinicMember(slug): Promise<{user, clinic, role}>` (404 if not member and not platform admin), `requirePlatformAdmin()`.
  - Login page: email + password and magic link via Supabase Auth.
  - Clinic layout: sidebar links Today, Calendar, Patients, Waitlist, Conversations, Simulator, Usage, Settings; red banner if `wa_token_invalid`; "Demo mode" badge if `channel_mode='simulator'`.
  - `POST /api/simulator` body `{slug, phone, inbound: Inbound}` → requires member; runs engine with channel `simulator` (contact `is_simulator=true`) and returns `{outbounds: Outbound[]}`; `POST /api/simulator` with `{slug, action: 'run_reminders'}` runs `sendDueReminders(now, channelFor, {clinicId, simulatorForceAll: true})` and returns the template outbounds per phone. `GET /api/simulator?slug&phone` → message history.
  - Simulator page: phone-frame chat; renders text, button chips, list (sheet with rows), template cards with buttons; phone number input (default `+447700900123`); buttons "Run reminders now", "Reset chat".

- [ ] **Step 1: Failing tests:** non-member → 404 json; member `hi` → menu outbounds; full booking via ids → appointment `source='simulator'`; run_reminders returns reminder template for a booking 2 h ahead.
- [ ] **Step 2–4:** Run FAIL → implement → PASS. Run `npm run build` → succeeds.
- [ ] **Step 5:** Commit `feat: auth, dashboard shell, simulator`.

### Task 15: Today and Calendar pages with staff booking

**Files:** Create `src/app/(clinic)/c/[slug]/page.tsx` (Today), `src/app/(clinic)/c/[slug]/calendar/page.tsx`, `src/app/(clinic)/c/[slug]/actions.ts`, `src/components/schedule/*`; Test `tests/actions/staff-booking.test.ts`

**Interfaces:**
- Produces server actions (all run `asUser`, write `audit`):
  - `staffBook(slug, input: {phone, patientName, relation, doctorId, startsAt: string /*ISO*/, sendWhatsapp: boolean}): Promise<{ok: true} | {ok: false, error: string}>` — normalises phone to E.164 using clinic country (`07700 900123` + GB → `+447700900123`; `082 123 4567` + ZA → `+27821234567`); finds/creates contact + patient; if `sendWhatsapp` sets consent `staff_ticked`; `bookAppointment` source `staff`; sends `staff_booking_confirm` template params `[patientName, doctorName, day, time]` when consented and not opted out.
  - `markStatus(slug, appointmentId, status)`, `staffCancel(slug, appointmentId)`, `staffReschedule(slug, appointmentId, doctorId, startsAt)`.
  - Today page: counters (today's patients, confirmed %, open slots today, waitlist size) and table time / patient / doctor / status badge / actions.
  - Calendar: day + week toggle, doctor filter, free slots clickable → booking dialog with the "Send WhatsApp reminders" checkbox (label: "Patient agreed to WhatsApp reminders").

- [ ] **Step 1: Failing tests:** staffBook with GB local number stores `+447700900123`; with `sendWhatsapp=false` → no reminders, no message; with true → consent `staff_ticked`, reminders scheduled, 1 template outbound; opted-out contact + true → no template (**Review Focus 5**); taken slot → `{ok:false, error:'That time was just taken'}`; non-member → throws.
- [ ] **Step 2–4:** Run FAIL → implement → PASS. `npm run build` → succeeds.
- [ ] **Step 5:** Commit `feat(dashboard): today, calendar, staff booking`.

### Task 16: Patients, Waitlist, Conversations pages

**Files:** Create `src/app/(clinic)/c/[slug]/patients/page.tsx`, `.../patients/[id]/page.tsx`, `.../waitlist/page.tsx`, `.../conversations/page.tsx`, `.../conversations/[contactId]/page.tsx`, `src/app/(clinic)/c/[slug]/patients/actions.ts`, `src/app/(clinic)/c/[slug]/conversations/actions.ts`; Test `tests/actions/conversations.test.ts`, `tests/actions/patients.test.ts`

**Interfaces:**
- Produces:
  - Patients: search (name/phone, ilike), grouped by contact; detail page shows appointments, messages, consent; buttons Export (downloads JSON from `exportPatientData`) and Delete (confirm dialog → `deletePatient`). Viewing detail writes audit `view_patient`.
  - Waitlist: waiting entries table; offers table with recipients and responses; staff can remove entry.
  - Conversations: list ordered by latest message with `Needs reply` filter; thread view; `staffReply(slug, contactId, body): Promise<{ok:true}|{ok:false, error:'outside_window'}>` — allowed only if `now - last_inbound_at < 24h`; `resolveHandoff(slug, contactId)` sets `needs_staff=false`.

- [ ] **Step 1: Failing tests:** staffReply within window delivers text; after 25 h → `outside_window`; resolveHandoff → bot answers again; delete action audited and patient name replaced.
- [ ] **Step 2–4:** Run FAIL → implement → PASS. `npm run build` → succeeds.
- [ ] **Step 5:** Commit `feat(dashboard): patients, waitlist, conversations`.

### Task 17: Usage and Settings pages

**Files:** Create `src/lib/cost.ts`, `src/app/(clinic)/c/[slug]/usage/page.tsx`, `src/app/(clinic)/c/[slug]/settings/page.tsx`, `src/app/(clinic)/c/[slug]/settings/actions.ts`; Test `tests/lib/cost.test.ts`, `tests/actions/settings.test.ts`

**Interfaces:**
- Produces:
  - `monthlyUsage(tx, clinicId, month: string /*YYYY-MM*/): Promise<{byCategory: Record<'service'|'utility', number>, freeServiceUsed: number, estimatedUsd: number}>` — billable delivered outbound messages; first 1,000 service messages of the month free; rate from `message_rates` by clinic country (latest `effective_from <= month start`). Simulator messages excluded.
  - Usage page: this month + last month cards, per-category counts, estimated cost, note "Estimate. Meta bills your WhatsApp account directly."
  - Settings actions: `updateClinicProfile`, `updateBotSettings` (reminder offsets as hour list, cutoff, max recipients, horizon, retention, info fields), `upsertDoctor`, `setDoctorHours(doctorId, rows)`, `addTimeOff`, `inviteStaff(email, role)` (owner only, Supabase Admin invite via service key env `SUPABASE_SERVICE_ROLE_KEY` — add to env), `removeStaff`. Zod validation: offsets 15–10080 min, cutoff 0–1440, max recipients 1–50. Every settings action writes audit `update_settings`.

- [ ] **Step 1: Failing tests:** cost: 1,200 service + 300 utility GB → `(200 + 300) × 0.022 = 11.00`; ZA rate used for ZA clinic; simulator messages ignored; settings: staff (not owner) cannot invite → error; invalid offset rejected; doctor hours saved and reflected in `freeSlotsFor`.
- [ ] **Step 2–4:** Run FAIL → implement → PASS. `npm run build` → succeeds.
- [ ] **Step 5:** Commit `feat(dashboard): usage and settings`.

### Task 18: FloeAI admin panel

**Files:** Create `src/app/(admin)/admin/page.tsx`, `src/app/(admin)/admin/clinics/new/page.tsx`, `src/app/(admin)/admin/clinics/[id]/page.tsx`, `src/app/(admin)/admin/rates/page.tsx`, `src/app/(admin)/admin/actions.ts`; Test `tests/actions/admin.test.ts`

**Interfaces:**
- Produces actions (all `requirePlatformAdmin`):
  - `createClinic({name, slug, country, ownerEmail}): Promise<{id}>` — timezone from country; seeds default info; invites owner.
  - `connectWhatsApp(clinicId, {phoneNumberId, wabaId, token})` — stores `encryptSecret(token)`, clears `wa_token_invalid`.
  - `sendTestMessage(clinicId, toPhone)` — plain text "FloeAI test message ✅" via whatsapp channel (works only inside 24 h window; UI says "message this number first from your phone").
  - `setTemplate(clinicId, purpose, name, approved)`; `setChannelMode(clinicId, mode)` — `whatsapp` refused unless token present and all 3 required purposes (`reminder`, `waitlist_offer`, `staff_booking_confirm`) approved.
  - `upsertRate(country, category, usd, effectiveFrom)`.
  - Pages: clinics table (country, mode, messages + est. cost this month, appointments this month); clinic detail with onboarding checklist (Number connected → Test message sent → Templates approved → Live) and webhook URL `${APP_URL}/api/whatsapp/webhook` + verify token copy boxes.

- [ ] **Step 1: Failing tests:** non-admin → throws; createClinic ZA → tz `Africa/Johannesburg`; connectWhatsApp stores encrypted (not equal to plain, decrypts back); setChannelMode `whatsapp` without approved templates → error listing missing purposes.
- [ ] **Step 2–4:** Run FAIL → implement → PASS. `npm run build` → succeeds.
- [ ] **Step 5:** Commit `feat: floeai admin panel`.

### Task 19: Seed, docs and end-to-end smoke

**Files:** Create `supabase/seed.sql`, `docs/deploy.md`, `docs/whatsapp-templates.md`, `docs/dpa-template.md`, `docs/privacy-notice.md`, `README.md`, `tests/e2e/simulator.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Seed: platform admin `admin@floeai.dev`; clinic `Sunrise Clinic` (slug `sunrise`, GB, London, simulator mode) owner `owner@sunrise.test`; doctors Dr Anita Sharma (GP), Dr James Carter (Dentist), Dr Priya Naidoo (Physio) Mon–Fri 09:00–17:00 15 min; 4 sample patients incl. a family contact; message_rates GB/ZA from Global Constraints.
- `whatsapp-templates.md`: 3 utility templates (name, category `UTILITY`, language, body with `{{1}}…`, buttons):
  - `appointment_reminder`: "Hi {{1}}, this is a reminder of your appointment with {{2}} on {{3}} at {{4}}." Buttons: Confirm, Cancel, Reschedule.
  - `waitlist_slot_open`: "Good news: an appointment with {{1}} on {{2}} at {{3}} has just become available. Tap below to book it." Button: YES, book it.
  - `booking_confirmation`: "Hi {{1}}, your appointment with {{2}} on {{3}} at {{4}} is booked." Buttons: Cancel, Reschedule.
  (Engine params order must match — update Task 9/10/15 param arrays if wording changes.)
- `deploy.md`: numbered, plain steps — Supabase project in London → run migrations → (optional) seed → enable pg_cron + pg_net → run `cron.sql` with real values; Vercel project → env vars → region `lhr1`; Meta app → webhook URL + verify token → subscribe `messages`; per-clinic WABA access → system-user token → templates → admin panel checklist. Each step ends with "How to check it worked".
- `dpa-template.md` + `privacy-notice.md`: plain-English drafts naming sub-processors Supabase, Vercel, Meta; marked "Draft — have a lawyer review".

- [ ] **Step 1: Write e2e test** `simulator.spec.ts`: log in as owner (seeded), open `/c/sunrise/simulator`, send `hi`, tap Book appointment → enter name → pick doctor → day → time, expect "Booked:" bubble; open Today/Calendar and see the appointment.
- [ ] **Step 2:** Run against local stack (`npm run build && npm start` with test DB + Supabase Auth stub or a local Supabase if available) → expect PASS. If Supabase Auth cannot run locally, run the same flow through `/api/simulator` in a Vitest test instead and note it in README.
- [ ] **Step 3:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` → all clean.
- [ ] **Step 4:** Commit `docs: seed, deploy guide, templates, privacy docs, e2e`.
