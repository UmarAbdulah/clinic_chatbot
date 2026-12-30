# FloeAI Clinic Automation — Design

Date: 2026-12-28
Status: draft for approval (v2 — no AI; UK only since 2026-12-30)

## 1. Intent and why

FloeAI wants its own product to sell to clinics: a WhatsApp assistant that books
appointments, sends reminders and refills cancelled slots from a waitlist, plus a
dashboard for clinic staff. Inspired by an Instagram reel (Hrienova) showing a busy
clinic losing hours to calling patients, noting bookings and sending reminders,
with no-shows, double bookings and missed reminders.

Why: a repeatable product FloeAI can sell to many clinics, instead of only one-off
client builds.

Success:
- FloeAI can set up a demo clinic in under an hour and show the full flow to a
  prospect before any Meta approval.
- A live clinic gets fewer no-shows, refilled cancellations, and less phone work.
- WhatsApp message costs stay low and visible.

## 2. Market

- **Market: United Kingdom only.** English-speaking, heavy
  WhatsApp use, GDPR-style privacy law (UK GDPR), strong currency.
- **English only.** No other languages in v1.
- Not targeted in v1: US (WhatsApp not HIPAA-compliant), UAE/Gulf (health data must
  stay in-country), non-English Europe/LatAm (needs translation — later).
- Buyers: private clinics, GP practices, dentists, physio, aesthetic clinics.

## 3. Goals

1. **Multi-clinic SaaS.** One deployment, many clinics, data isolated per clinic,
   each clinic on its own WhatsApp number.
2. **WhatsApp booking with fixed options only** (buttons and lists, no AI). Patient
   messages the clinic → picks who it's for → doctor → day → time → booked.
3. **Reminders** before each appointment (default 24 h and 2 h, configurable) with
   Confirm / Cancel / Reschedule buttons.
4. **Smart waitlist.** A freed slot is offered to waiting patients; first YES wins;
   never double-books.
5. **Clinic dashboard** for staff: today, calendar, patients, waitlist,
   conversations, settings, message usage and cost.
6. **FloeAI admin panel** to create clinics, connect WhatsApp, and see usage.
7. **Built-in WhatsApp simulator** using the exact same bot engine, for demos and
   testing without Meta.
8. **Privacy compliance basics** for UK GDPR: consent records, opt-out,
   patient data export and deletion, retention, audit log, EU/UK hosting.

## 4. Non-goals (v1)

- Any AI / free-text understanding. Unrecognised text → show the menu again.
- Voice receptionist / phone calls.
- Languages other than English.
- Payments, deposits, subscription billing inside the app (FloeAI invoices manually).
- Medical records, prescriptions, diagnoses, lab results — **no clinical data**.
- Google Calendar / practice-management-system (EMR) sync.
- Patient web booking page or mobile app.
- Meta Embedded Signup (self-serve WhatsApp connect).
- Multiple branches per clinic (a branch = separate clinic account).
- SMS fallback.

## 5. Anti-goals (failure even if it "works")

- Two patients in the same slot, by any path.
- A patient gets another clinic's message, or one clinic sees another's data.
- Spam: duplicate reminders, offers after a slot is gone, messages after opt-out,
  messages to people without consent.
- Chatty bot that burns WhatsApp money (every bot message is billed).
- Demo works in simulator but breaks on real WhatsApp.

## 6. Constraints

### Stack (decided: one Next.js app)
- Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui.
- Supabase: Postgres, Auth, Row Level Security. **Region: London (eu-west-2).**
- Vercel, functions pinned to London (`lhr1`). Works on Hobby plan.
- Scheduler: **Supabase pg_cron + pg_net** calls `/api/cron/tick` every 5 minutes
  (Vercel Cron on Hobby only runs daily). Tick is idempotent.
- WhatsApp: Meta WhatsApp Business **Cloud API** directly.

### WhatsApp rules and costs
- Meta charges per **delivered message sent by the clinic**. Since 1 Oct 2026 this
  includes bot replies inside the 24 h window (after 1,000 free service messages a
  month) and utility templates. Patient messages to the clinic are free.
- Rough rates: UK ≈ $0.022 per utility/service message.
  Rates change; stored in a config table, not hard-coded.
- **The clinic owns its WhatsApp Business Account and pays Meta directly.** FloeAI
  charges only its software fee.
- Free-form replies only inside 24 h of the patient's last message; outside it,
  Meta-approved templates only (reminders, waitlist offers, staff-booking confirms).
- Reply buttons: max 3 per message. List messages: max 10 rows.
- Webhook: verify token + `X-Hub-Signature-256` check; idempotent (dedupe by
  message id) because Meta retries.

### Privacy (UK GDPR)
- Appointment data with a clinic name counts as health-related personal data
  (special category under GDPR). Handled as: data minimisation, consent, EU/UK
  hosting, access control, audit, retention, export/delete.
- Sub-processors: Supabase, Vercel, Meta (WhatsApp). Listed in a DPA template.
- Not legal advice; FloeAI should get the DPA template reviewed before first sale.

### Delivery
- Built and tested locally by Claude. FloeAI deploys to its own Supabase / Vercel /
  Meta accounts using a written step-by-step guide.

## 7. Approaches considered

| Approach | Trade-off |
|---|---|
| **A. One Next.js app + Supabase** (chosen) | One codebase for dashboard, webhook, cron. Easiest to sell, own, debug. Slot locking in Postgres. Flow changes need a dev. |
| B. n8n bot + Next.js dashboard | Visual flows, quick tweaks. Two systems, messy multi-clinic, harder to prevent double booking. |
| C. Django/Flask + Next.js | Strong Python backend. Two codebases/deploys, slower, no gain now. |

Owner picked **A**.

## 8. The design

### 8.1 Roles
- **FloeAI admin** — creates and connects clinics and sees totals only. No access to patient data, dashboards or
  clinic logins (enforced in the database). The first login is created with the clinic; the clinic manages its team.
- **Clinic team** — one level of access for everyone at a clinic: schedule, shifts,
  patients, waitlist, conversations, settings, team logins, data requests.
  (Changed 2026-12-30: the separate owner and staff roles were removed.)
- **Patient** — WhatsApp only, no login.

### 8.2 Data model (Postgres)

All clinic tables carry `clinic_id`; RLS limits rows to that clinic's members.
Webhook and cron use the service role and always filter by clinic.

- `clinics` — name, slug, country (`GB`), timezone (`Europe/London`), address, phone, channel_mode (`simulator` | `whatsapp`),
  wa_phone_number_id, wa_business_account_id, wa_access_token_encrypted,
  reminder_offsets_minutes (default `{1440,120}`), waitlist_offer_cutoff_minutes
  (default 60), booking_horizon_days (default 14), info (jsonb: address, opening
  hours text, parking, fees text, website), message_retention_days (default 365),
  active.
- `clinic_members` — user_id, clinic_id, role (`owner` | `staff`).
- `platform_admins` — user_id.
- `doctors` — name, title/specialty, slot_minutes (default 15), active.
- `doctor_hours` — doctor_id, weekday, start_time, end_time (split shifts allowed).
- `doctor_time_off` — doctor_id, starts_at, ends_at, reason.
- `contacts` — the WhatsApp number: clinic_id, phone (E.164), display_name,
  wa_consent, wa_consent_source (`inbound_message` | `staff_ticked`),
  wa_consent_at, opted_out, opted_out_at, is_simulator, created_at.
  Unique (clinic_id, phone).
- `patients` — the person seen: clinic_id, contact_id, name, relation (`self` |
  `parent` | `child` | `spouse` | `other`), created_at. **One contact → many
  patients (family bookings).**
- `appointments` — clinic_id, doctor_id, patient_id, starts_at, ends_at, status
  (`booked` | `confirmed` | `cancelled` | `completed` | `no_show`), source
  (`whatsapp` | `staff` | `waitlist` | `simulator`), send_whatsapp (bool),
  cancelled_at, cancelled_by. **Partial unique index on (doctor_id, starts_at)
  where status in ('booked','confirmed')** — DB-level guarantee against double
  booking.
- `waitlist_entries` — clinic_id, patient_id, doctor_id (null = any),
  preferred_date (null = any within horizon), status (`waiting` | `fulfilled` |
  `cancelled` | `expired`).
- `slot_offers` — clinic_id, doctor_id, starts_at, status (`open` | `claimed` |
  `expired`), claimed_by_patient_id.
- `slot_offer_recipients` — offer_id, waitlist_entry_id, contact_id, sent_at,
  response.
- `reminders` — appointment_id, offset_minutes, send_at, status (`pending` |
  `sent` | `skipped` | `failed`). Unique (appointment_id, offset_minutes).
- `conversations` — clinic_id, contact_id, state (jsonb), last_inbound_at,
  needs_staff (bool), updated_at.
- `messages` — clinic_id, contact_id, direction, channel, wa_message_id (unique),
  type, body (jsonb), status (`sent` | `delivered` | `read` | `failed`),
  pricing_category (`service` | `utility` | null), billable (bool), created_at.
- `wa_templates` — clinic_id, name, purpose (`reminder` | `waitlist_offer` |
  `staff_booking_confirm` | `waitlist_taken`), approved.
- `message_rates` — country, category, usd_per_message, effective_from.
- `audit_log` — clinic_id, user_id, action, target, created_at (staff views of
  patient records, exports, deletions, setting changes).

### 8.3 Slot engine

Pure function `getFreeSlots(doctor, date, clinic)`: doctor hours for that weekday,
cut into `slot_minutes`, minus time off, minus booked/confirmed appointments,
minus past slots (+15 min buffer), within booking horizon. Computed in the clinic
timezone (handles UK/SA daylight-saving correctly), stored as UTC.

### 8.4 Bot engine (shared by WhatsApp and simulator)

`handleInbound(clinic, phone, message) → OutboundMessage[]`. A channel adapter
sends them (Cloud API or simulator). The engine doesn't know the channel.

**Fixed options only. Message count kept low** (each bot message costs money).

Main menu (one message, 3 buttons): **Book appointment** · **My appointments** ·
**Clinic info**.

Booking flow (state in `conversations.state`):
1. **Who is it for?** First-time contact: ask their name (one text reply).
   Returning contact: list of their patients + "Someone else" (asks name, then
   relation as a list). Skipped when the contact has exactly one patient and taps
   "Book" — the bot asks "For {name}?" only if they have more than one.
2. **Doctor** — list message (skipped if the clinic has one doctor). Includes
   "Any doctor".
3. **Day** — list of the next days that have free slots (≤10 rows).
4. **Time** — list of free times that day (≤9 rows + "Later times").
5. **Booked** — one confirmation message with Cancel / Reschedule buttons.
   If the slot was just taken (unique index conflict): "Sorry, that time was just
   taken" + fresh time list.
6. **No slots** — "No times available" + buttons **Join waitlist** / **Other day**.

Other flows:
- **My appointments** — list of upcoming ones; picking one shows Cancel /
  Reschedule / Back.
- **Reschedule** = pick new day/time first, then the old slot is cancelled only
  after the new one is booked (old slot then triggers waitlist).
- **Clinic info** — one message built from `clinics.info`.
- **Talk to reception** — row in the main menu list → sets `needs_staff`; bot stays
  silent on that contact until staff marks it resolved.
- **Keywords** any time (case-insensitive): `menu`, `hi`/`hello` → menu;
  `stop` → opt out (confirmation message, then nothing more); `start` → opt in.
- **Unrecognised text** → "Please choose an option below" + main menu.
- Times always shown as e.g. "Tue 6 Jan, 2:30 pm".

### 8.5 Reminders
- Created at booking for each offset still in the future, only if the contact has
  consent and isn't opted out.
- Cron sends due reminders (template) with **Confirm / Cancel / Reschedule**.
  Confirm → `confirmed`. Cancel → `cancelled` → waitlist trigger.
- Simulator: reminders appear in the simulator chat; "Run reminders now" button.

### 8.6 Smart waitlist
Trigger: appointment cancelled and slot starts > cutoff (60 min) from now.
1. Create `slot_offers` (open).
2. Matching `waiting` entries (same doctor or "any"; date matches or null),
   consented and not opted out, oldest first → each gets offer template:
   "A {time} slot with {doctor} just opened. Tap YES to book." + **YES, book it**.
3. YES → one transaction: lock offer `for update`; if open and slot free → insert
   appointment (source `waitlist`), offer `claimed`, entry `fulfilled`, confirm.
   Else → "Sorry, this slot has been taken. You're still on the waitlist."
4. Losers are **not** messaged proactively (saves cost); they get the "taken"
   reply only if they tap YES.
5. Offers expire at slot start minus cutoff.
6. Max offer recipients per slot: 10 (configurable) to cap cost.

### 8.7 Clinic dashboard
- **Today** — schedule list (time, patient, doctor, status chip); actions: arrived/
  completed, no-show, cancel, reschedule. Counters: today's patients, confirmed %,
  open slots, waitlist size.
- **Calendar** — day/week per doctor. Staff booking form: phone, patient name,
  relation, doctor, time, **"Send WhatsApp reminders" checkbox** (reception asks
  the patient). Ticked → consent `staff_ticked`, confirmation template + reminders.
- **Patients** — search by name/phone, grouped by contact (family); history;
  consent status; **Export data** (JSON/CSV) and **Delete patient** (erases
  personal data, keeps anonymised appointment counts).
- **Waitlist** — entries, live offers (sent to / replied / won).
- **Conversations** — WhatsApp threads; staff reply (free text only inside 24 h);
  "needs staff" filter.
- **Simulator** — phone-style chat with a fake number; same engine.
- **Usage** — messages sent this month by category, free allowance used,
  **estimated WhatsApp cost** (counts × `message_rates`).
- **Settings** — clinic profile, timezone, doctors/hours/time off, staff,
  reminder offsets, waitlist cutoff and max recipients, clinic info text,
  retention, channel mode.

### 8.8 FloeAI admin panel
- Clinics list: status, country, channel mode, messages and estimated cost this
  month, appointments this month.
- Create clinic + invite owner (Supabase Auth invite email).
- WhatsApp connection: phone number id, WABA id, permanent system-user token;
  "Send test message"; webhook URL + verify token to copy.
- Onboarding checklist: number connected → test message → templates approved →
  go live (switch channel_mode).
- Edit `message_rates`.

### 8.9 WhatsApp integration
- One webhook `/api/whatsapp/webhook` for all clinics; route by
  `metadata.phone_number_id`; verify signature; dedupe; return 200 quickly.
- Status webhooks update `messages.status`, `pricing_category`, `billable`.
- One FloeAI Meta App (app secret in env). Each clinic owns its WABA in its own
  Business Manager and gives FloeAI access; FloeAI subscribes its app and stores a
  permanent system-user token (encrypted AES-GCM, key in env). Token failure →
  red "WhatsApp disconnected" banner.
- Template texts shipped in `docs/whatsapp-templates.md` (all `utility`
  category, no promotional wording so Meta doesn't reclassify them as marketing).
- Go-live waits on Meta template approval (hours to days); demo uses simulator.

### 8.10 Security & privacy
- RLS on every clinic table; tests prove clinic A can't read clinic B.
- Cron route protected by secret header; webhook by Meta signature.
- Tokens encrypted; never sent to the browser.
- Consent required before any template message; opt-out respected everywhere.
- Retention job deletes message bodies older than `message_retention_days`.
- Audit log for patient views, exports, deletions, settings changes.
- Docs: privacy notice wording for clinics, DPA template, sub-processor list.

### 8.11 Testing
- Unit: slot engine (DST, split shifts, time off, past), bot state machine (every
  step, keywords, bad input, family flow), reminder scheduling, cost calc.
- Integration (local Postgres): RLS isolation, unique index, waitlist race (two
  YES at once → exactly one appointment), webhook dedupe.
- Manual E2E through the simulator.

### 8.12 Delivery
Git repo with README, `.env.example`, Supabase migrations + seed (demo "Sunrise
Clinic", London, 3 doctors, sample patients), deploy guide (Supabase → Vercel →
pg_cron → Meta webhook → templates), template texts, DPA template + privacy notice.

## 9. Decided by the owner
- FloeAI product for many clinics. No voice. One Next.js app.
- No AI — fixed options only.
- English only; market: UK only.
- Staff-booked patients get reminders when reception ticks consent.
- Family bookings (one number, several patients).
- Clinic pays its own WhatsApp bill; FloeAI charges a software fee.

## 10. My calls (owner can override)
- Supabase London region + Vercel London functions; pg_cron scheduler.
- Clinic owns its WABA; permanent system-user token; demo-first onboarding.
- Defaults: reminders 24 h + 2 h; waitlist cutoff 60 min; max 10 offer recipients;
  losers not messaged proactively; message retention 365 days.
- Usage/cost screen per clinic and in admin.

## 11. Left to the builder
- Folder structure, UI styling (clean, clinic-friendly), exact bot wording.
- Test framework (Vitest recommended).
- Simulator layout.
