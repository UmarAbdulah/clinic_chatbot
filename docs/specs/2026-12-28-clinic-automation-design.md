# FloeAI Clinic Automation — Design

Date: 2026-12-28
Status: draft for approval

## 1. Intent and why

FloeAI wants its own product to sell to clinics: a WhatsApp assistant that books
appointments, sends reminders and refills cancelled slots from a waitlist, plus a
dashboard for clinic staff. It is inspired by an Instagram reel (Hrienova) showing
"a busy clinic, 50–60 patients a day, bookings by call and WhatsApp, hours lost
calling patients, noting bookings and sending reminders, no-shows, double bookings
and missed reminders".

Why: it gives FloeAI a repeatable product (sell the same system to many clinics)
instead of only one-off client builds. Success = FloeAI can onboard a clinic in
under an hour, demo the full flow to a prospect without Meta approval, and the
clinic sees fewer no-shows and less manual phone work.

## 2. Goals

1. **Multi-clinic SaaS.** One deployment, many clinics. Each clinic's data is
   isolated. Each clinic has its own WhatsApp number.
2. **WhatsApp booking.** Patient messages the clinic number → picks doctor → picks
   day → taps a free slot → booked and confirmed. Also handles free text
   ("kal shaam 5 baje", "Dr Anita ka time hai?") via AI.
3. **Reminders.** Automatic WhatsApp reminders before each appointment
   (default 24 h and 2 h before; configurable per clinic) with buttons
   Confirm / Cancel / Reschedule.
4. **Smart waitlist.** When a slot frees up (cancel / reschedule / staff action),
   every matching waitlisted patient gets a WhatsApp offer; the first to reply YES
   gets the slot; the others are told it's taken. Never double-books.
5. **Clinic dashboard.** Today's schedule with statuses, calendar view per doctor,
   patients list, waitlist, conversations (read + staff can reply), doctors and
   working hours, clinic settings (hours, reminder timing, FAQ answers, bot language).
6. **FloeAI admin panel.** FloeAI staff create clinics, invite the clinic owner,
   enter the clinic's WhatsApp credentials, and see usage per clinic.
7. **Built-in WhatsApp simulator.** A chat screen inside the dashboard that runs the
   exact same bot engine without Meta. Used for demos and for testing. Switching a
   clinic from simulator to real WhatsApp is a settings change.

## 3. Non-goals (v1)

- AI voice receptionist / phone calls (explicitly removed by owner for now).
- Payments, invoicing, subscription billing inside the app (FloeAI bills clinics
  manually in v1).
- Medical records, prescriptions, diagnoses, lab reports — we store **no clinical
  data**, only name, phone, appointment and messages.
- Google Calendar / external EMR sync.
- Patient-facing web booking page or mobile app.
- Meta Embedded Signup (self-serve WhatsApp connection). FloeAI connects numbers
  manually in v1.
- Multiple branches per clinic (a branch = a separate clinic account in v1).

## 4. Anti-goals (would be a failure even if it "works")

- Two patients booked into the same slot (any path: bot, waitlist, staff).
- A patient receives a message meant for another clinic, or one clinic can see
  another clinic's data.
- The bot invents availability, fees or medical advice. AI may only answer from
  clinic-provided FAQ/settings and must never give medical advice.
- Spamming patients (duplicate reminders, waitlist offers after the slot is gone,
  messages to patients who opted out).
- Demo only works in simulator and breaks on real WhatsApp (simulator must use the
  same engine, not a mock of it).

## 5. Constraints

- **Stack (decided by owner):** one Next.js app.
  - Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui.
  - Supabase: Postgres, Auth, Row Level Security.
  - Hosting: Vercel (works on the free Hobby plan). Scheduled jobs: **Supabase
    pg_cron + pg_net** calls a protected API route (`/api/cron/tick`) every
    5 minutes. (Vercel Cron on Hobby only runs daily, so it is not used.) The tick
    is idempotent, so a missed or double tick is harmless.
  - Webhook: answers Meta within its timeout; Claude calls use a short timeout
    (8 s) with a fallback reply ("Sorry, please choose from the menu") so the
    function never hangs.
  - AI: Anthropic Claude API (server-side only).
  - WhatsApp: Meta WhatsApp Business **Cloud API** directly (no BSP like Twilio).
- **WhatsApp rules:**
  - Free-form replies only inside 24 h of the patient's last message. Reminders and
    waitlist offers usually fall outside → must use Meta-approved **templates**.
  - Interactive reply buttons: max 3 per message. List messages: max 10 rows.
  - Webhooks must be verified (verify token) and signature-checked
    (`X-Hub-Signature-256` with app secret).
  - Meta retries webhooks → handling must be idempotent (dedupe by message id).
- **Market:** clinics in Pakistan / South Asia first. Patients write English,
  Roman Urdu and Urdu. Times shown in 12-hour format in the clinic's timezone.
- **Secrets:** each clinic's WhatsApp access token is stored encrypted at rest
  (app-level AES-GCM with a key from env), never sent to the browser.
- I (Claude) build and test locally; deploying to FloeAI's Vercel/Supabase/Meta
  accounts is done by the owner with a written step-by-step guide.

## 6. Approaches considered

| Approach | Trade-off |
|---|---|
| **A. One Next.js app + Supabase** (chosen) | One codebase for dashboard, webhook, AI, cron. Easiest to sell, own, debug and hand to the team. Slot locking done cleanly in Postgres. Flows are code, so changes need a dev. |
| B. n8n for bot + Next.js dashboard | Visual, quick-to-tweak flows. But two systems to host/sync, messy with many clinics, harder to guarantee no double-booking. |
| C. Django/Flask backend + Next.js frontend | Strong Python backend for future heavy AI. Two codebases and deploys, slower, no gain now. |

Owner picked **A**.

## 7. The design

### 7.1 Roles

- **FloeAI admin** — super-admin; manages all clinics.
- **Clinic owner** — manages their clinic: doctors, staff, settings.
- **Clinic staff** (receptionist) — schedule, patients, waitlist, conversations.
- **Patient** — only ever uses WhatsApp; no login.

### 7.2 Data model (Postgres)

All clinic-owned tables carry `clinic_id`; RLS restricts rows to members of that
clinic. Server-side jobs/webhook use the service role and always filter by clinic.

- `clinics` — name, slug, timezone (default `Asia/Karachi`), address, phone,
  bot_language (`en` | `roman_ur` | `auto`), channel_mode (`simulator` | `whatsapp`),
  wa_phone_number_id, wa_business_account_id, wa_access_token_encrypted,
  reminder_offsets_minutes (int[], default `{1440,120}`), waitlist_offer_cutoff_minutes
  (default 60: don't offer slots starting sooner than this), booking_horizon_days
  (default 14), faq (jsonb: fees, address, timings, custom Q&A), active.
- `clinic_members` — user_id, clinic_id, role (`owner` | `staff`).
- `platform_admins` — user_id (FloeAI staff).
- `doctors` — name, specialty, slot_minutes (default 15), active.
- `doctor_hours` — doctor_id, weekday (0–6), start_time, end_time (multiple rows per
  day allowed for split shifts).
- `doctor_time_off` — doctor_id, starts_at, ends_at, reason.
- `contacts` — the WhatsApp number. clinic_id, phone (E.164), display_name,
  wa_consent (bool), wa_consent_source (`inbound_message` | `staff_ticked`),
  wa_consent_at, opted_out (bool), is_simulator (bool), created_at.
  Unique (clinic_id, phone). A contact who messages the clinic first gets consent
  automatically (`inbound_message`).
- `patients` — the person being seen. clinic_id, contact_id, name, relation
  (`self` | `parent` | `child` | `spouse` | `other`), created_at. **One contact can
  have many patients (family bookings).** Messages, reminders and offers go to the
  contact's number and name the patient ("Reminder: Ammi's appointment with…").
- `appointments` — clinic_id, doctor_id, patient_id (contact via patient), starts_at, ends_at,
  status (`booked` | `confirmed` | `cancelled` | `completed` | `no_show`),
  source (`whatsapp` | `staff` | `waitlist` | `simulator`), notes (admin-only,
  non-clinical), cancelled_at.
  **Partial unique index on (doctor_id, starts_at) where status in
  ('booked','confirmed')** — the database itself makes double booking impossible.
- `waitlist_entries` — clinic_id, patient_id, doctor_id (nullable = any doctor),
  preferred_date (nullable = any day within horizon), status (`waiting` |
  `fulfilled` | `cancelled` | `expired`), created_at.
- `slot_offers` — clinic_id, doctor_id, starts_at, status (`open` | `claimed` |
  `expired`), claimed_by_patient_id, created_at.
- `slot_offer_recipients` — offer_id, waitlist_entry_id, patient_id, sent_at,
  response (`yes` | `late` | null).
- `reminders` — appointment_id, offset_minutes, send_at, status (`pending` | `sent`
  | `skipped` | `failed`). Unique (appointment_id, offset_minutes).
- `conversations` — clinic_id, patient_id, state (jsonb: current flow step,
  chosen doctor/date, etc.), last_inbound_at (for the 24 h window), updated_at.
- `messages` — clinic_id, patient_id, direction (`in` | `out`), channel
  (`whatsapp` | `simulator`), wa_message_id (unique, for dedupe), type, body (text /
  json), status (`sent` | `delivered` | `read` | `failed`), created_at.
- `wa_templates` — clinic_id, name, language, purpose (`reminder` | `waitlist_offer`
  | `booking_confirm`), approved (bool).

### 7.3 Slot engine

Pure function: `getFreeSlots(doctor, date, clinic)` =
doctor_hours for that weekday, cut into `slot_minutes` steps, minus time off,
minus booked/confirmed appointments, minus slots in the past (+ 15 min buffer),
limited to `booking_horizon_days`. All math in the clinic's timezone, stored as
UTC `timestamptz`.

### 7.4 Bot engine (shared by WhatsApp and simulator)

One function: `handleInbound(clinic, patientPhone, message) → OutboundMessage[]`.
A channel adapter sends the outbound list (WhatsApp Cloud API, or writes to the
simulator chat). The engine never knows which channel it is on.

Flow (state machine stored in `conversations.state`):

1. **Greeting / menu** — "Assalam o Alaikum! Welcome to {clinic}. How can I help?"
   Buttons: *Book appointment*, *My appointments*, *Clinic info*.
2. **Who is it for?** — if the contact has no patients yet, ask the name once
   (relation `self`). If they have patients, list them as buttons + "Someone else"
   (asks name + relation). Max 3 buttons → use a list message when >2 patients.
3. **Pick doctor** — list message of active doctors (skip if only one).
4. **Pick day** — buttons/list: Today, Tomorrow, next days with free slots.
5. **Pick slot** — list of free times (≤10; "More times" row pages forward).
6. **Book** — insert appointment (unique index guards race). Success → confirmation
   + reminders scheduled. Conflict → "Sorry, that time was just taken" + fresh slots.
7. **No slots** — offer *Join waitlist* for that doctor/day (or any day).
8. **My appointments** — show upcoming; each can be cancelled or rescheduled.
9. **Clinic info** — answers from `clinics.faq`.
10. **Free text** — sent to Claude with: clinic FAQ, doctor list, today's date,
    current state. Claude returns **structured JSON only** (intent + extracted
    doctor/date/time), e.g. `{intent:"book", doctor_id, date, time}` or
    `{intent:"faq", answer}`. The engine validates against real data (a time
    Claude extracts must be an actual free slot) and continues the normal flow.
    Claude never writes to the database directly and never answers medical
    questions (reply: please visit / call the clinic).
11. **Keywords** at any step: "menu", "cancel", "stop" (opt-out → no more
    reminders/offers), "start" (opt back in).
12. **Human handoff** — "Talk to reception" button flags the conversation in the
    dashboard; bot stays quiet on that conversation until staff resolves it.

Replies are in the clinic's bot_language; in `auto`, replies follow the
patient's language (English or Roman Urdu). The bot **understands** Urdu script
(Claude reads it) but **replies** in Roman Urdu in that case — no Urdu-script
templates or right-to-left UI in v1.

### 7.5 Reminders

- On booking, rows in `reminders` are created for each offset still in the future.
- Cron every 5 min: send due `pending` reminders for `booked`/`confirmed`
  appointments of non-opted-out patients; skip otherwise.
- Sent via approved template with buttons *Confirm* / *Cancel* / *Reschedule*.
  Confirm → status `confirmed`. Cancel → `cancelled` + triggers waitlist.
- In simulator mode, reminders appear in the simulator chat; a "Run reminders now"
  dev button lets demos skip waiting.

### 7.6 Smart waitlist

Trigger: an appointment becomes `cancelled` (by patient, staff or reminder reply)
and its slot starts more than `waitlist_offer_cutoff_minutes` from now.

1. Create `slot_offers` row (`open`).
2. Find matching `waiting` entries (same doctor or any-doctor; preferred_date
   matches or null), oldest first. Send each an offer template:
   "A {time} slot with {doctor} on {day} just opened. Reply YES to book."
   with a *YES, book it* button.
3. On YES: in one transaction, lock the offer (`select … for update`); if still
   `open` and the slot is still free → insert appointment (source `waitlist`),
   mark offer `claimed`, entry `fulfilled`, confirm to patient. Otherwise reply
   "Sorry, this slot has already been taken. You're still on the waitlist."
4. After claim, the other recipients are told the slot was taken (only if inside
   the 24 h window; otherwise no message — their next YES gets the "taken" reply).
5. Offers expire at slot start minus cutoff (cron).

Dashboard shows the offer live: who got it, who replied, who won.

### 7.7 Dashboard (clinic)

- **Today** — the reel's "Today's schedule": time, patient, doctor, status chip
  (Confirmed / Booked / No-show / Cancelled / Completed). Quick actions: mark
  arrived/completed, no-show, cancel, reschedule. Counters: today's patients,
  confirmed %, open slots, waitlist size.
- **Calendar** — day/week view per doctor; staff can book manually for walk-ins
  and phone calls (same slot engine and unique index). The staff booking form has
  phone, patient name, relation and a **"Send WhatsApp reminders" checkbox**
  (reception asks the patient). Ticked → contact gets `wa_consent` with source
  `staff_ticked` and reminders are scheduled; unticked → no WhatsApp messages
  for that booking. A booking confirmation template is sent when ticked.
- **Patients** — search by name/phone; grouped by contact (family members under
  one number); history of appointments and messages; consent status.
- **Waitlist** — waiting entries, live offers.
- **Conversations** — inbox of WhatsApp threads; staff can reply (free text only
  inside 24 h window, enforced); handoff flags.
- **Simulator** — phone-style chat; pick/enter a fake patient number; see the bot
  respond; "Run reminders now"; "Cancel an appointment" to watch waitlist fire.
- **Settings** — clinic profile, timezone, doctors + hours + time off, staff
  members, reminder offsets, waitlist cutoff, FAQ, bot language, channel mode.

### 7.8 FloeAI admin panel

- Clinics list (status, channel mode, messages this month, appointments this month).
- Create clinic + invite owner by email (Supabase Auth invite).
- WhatsApp connection form: phone number id, WABA id, access token; "Send test
  message" button; webhook URL + verify token shown for copy.
- Template checklist: which required templates exist/approved for the clinic.

### 7.9 WhatsApp integration

- Single webhook route `/api/whatsapp/webhook` for all clinics: GET = verification,
  POST = messages/status. Signature check with app secret. Route to clinic by
  `metadata.phone_number_id`. Dedupe by `wa_message_id`. Respond 200 fast; process
  inline (Vercel function) — work per message is small.
- One Meta App (FloeAI's) with the app secret in env. **Each clinic owns its own
  WhatsApp Business Account** (in the clinic's Meta Business Manager, so the clinic
  keeps its number if it leaves). The clinic adds FloeAI as a partner / gives
  access; FloeAI subscribes its app to that WABA and creates a **permanent
  system-user token**, entered in the admin panel. No token-refresh logic needed;
  a failing token shows a red "WhatsApp disconnected" banner.
- Templates are submitted in the clinic's WABA. Approval can take hours to days,
  so the "onboard in under an hour" goal covers the **demo/simulator setup**;
  going live on real WhatsApp waits for Meta. The admin onboarding checklist
  shows: number connected → test message sent → templates approved → go live.
- Template text files shipped in `/docs/whatsapp-templates.md` so FloeAI can
  submit them in Meta Business Manager for each clinic.

### 7.10 Security & privacy

- RLS on every clinic table; tests prove clinic A can't read clinic B.
- Cron and webhook routes protected (cron secret header; Meta signature).
- Tokens encrypted; AI calls send only what's needed (no full patient history).
- Opt-out respected everywhere.
- No clinical data stored.

### 7.11 Testing

- Unit tests: slot engine (timezones, split shifts, time off, past slots), bot
  state machine (each step, keywords, bad input), waitlist claim race (two YES at
  once → exactly one appointment), reminder scheduling.
- Integration tests against a local Postgres (Supabase local / docker or plain
  Postgres) for RLS and the unique index.
- AI calls mocked in tests; one optional live smoke test.
- Simulator used for manual end-to-end demo.

### 7.12 Delivery

- Git repo with README, `.env.example`, Supabase migrations + seed (demo clinic
  "Sunrise Clinic" with 3 doctors and sample patients), deploy guide (Supabase →
  Vercel → Meta webhook → templates), WhatsApp template texts.

## 8. Decided by the owner

- FloeAI product sold to many clinics (multi-clinic).
- No voice receptionist for now.
- One Next.js app (approach A).
- Staff-booked (phone/walk-in) patients get WhatsApp reminders when reception
  ticks a consent box.
- Family bookings: one number can book for several people.

## 9. My calls (owner can override)

- Supabase + Vercel; scheduler via Supabase pg_cron (works on Vercel Hobby);
  Meta Cloud API direct; Claude for AI.
- Each clinic owns its WhatsApp Business Account; FloeAI uses a permanent
  system-user token. Fast onboarding = demo; go-live waits on Meta template approval.
- Bot understands Urdu script, replies in English / Roman Urdu.
- Built-in simulator so demos work before Meta approval.
- Default reminders 24 h and 2 h; waitlist "first YES wins", cutoff 60 min.
- Default timezone Asia/Karachi; English + Roman Urdu bot.
- Billing, Embedded Signup, voice, calendar sync left for later.

## 10. Left to the builder

- Folder structure, component library details, exact UI styling (clean, clinic-
  friendly, orange/teal accents fine).
- Exact wording of bot messages (short, polite, bilingual-ready).
- Test framework choice (Vitest recommended).
- How the simulator is laid out on screen.
