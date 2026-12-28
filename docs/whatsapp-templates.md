# WhatsApp message templates

Each clinic submits these three templates in **WhatsApp Manager → Message templates → Create**.

- Category: **Utility** (keep the wording free of anything promotional, or Meta may re-classify it as Marketing, which costs more)
- Language: **English (UK)** — `en_GB`
- Buttons: **Quick reply**, in exactly the order shown (the app attaches the booking id to each one)

After Meta approves a template, tick **Approved by Meta** next to it in the FloeAI admin panel (clinic page). If you used a different name or language, type that there too.

The order of `{{1}}`, `{{2}}`… must not change: the app fills them in that order. The same wording lives in `src/lib/templates.ts` (used to preview messages on screen) — change both together.

## 1. `appointment_reminder`

> Hi {{1}}, this is a reminder of your appointment with {{2}} on {{3}} at {{4}}.

Buttons: `Confirm`, `Cancel`, `Reschedule`
Sample values: `Sara`, `Dr Anita Sharma`, `Tue 6 Jan`, `2:30 pm`

## 2. `waitlist_slot_open`

> Good news: an appointment with {{1}} on {{2}} at {{3}} has just become available. Tap below to book it.

Buttons: `YES, book it`
Sample values: `Dr Anita Sharma`, `Tue 6 Jan`, `2:30 pm`

## 3. `booking_confirmation`

> Hi {{1}}, your appointment with {{2}} on {{3}} at {{4}} is booked.

Buttons: `Cancel`, `Reschedule`
Sample values: `Sara`, `Dr Anita Sharma`, `Tue 6 Jan`, `2:30 pm`
