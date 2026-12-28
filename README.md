# FloeAI Clinic

WhatsApp booking, reminders and smart waitlist for clinics (UK + South Africa). One Next.js app + Supabase.

- Design: `docs/specs/2026-12-28-clinic-automation-design.md`
- Build plan: `docs/superpowers/plans/2026-12-28-clinic-automation.md`

## Status

Plan **Tasks 1–13 are done** (core engine): database + access rules, slot engine, booking, WhatsApp bot flows
(family bookings, doctor paging/specialties, my appointments, cancel/reschedule, clinic info, reception handoff,
STOP/START), reminders, smart waitlist, WhatsApp Cloud API + simulator channels, webhook
(`/api/whatsapp/webhook`), scheduled job (`/api/cron/tick`), retention, patient export/delete.

**Next: Task 14 onwards** — login, dashboard pages, simulator screen, admin panel, seed data, deploy guide.
In Claude Code: *"Continue docs/superpowers/plans/2026-12-28-clinic-automation.md from Task 14."*

## Run the tests

Needs Node 22 and PostgreSQL 16 binaries (tests start a throwaway Postgres).

```bash
npm install
npm test             # uses /usr/lib/postgresql/16/bin by default
# other install location:   PG_BIN=/opt/homebrew/opt/postgresql@16/bin npm test
# or an existing empty DB:  TEST_DATABASE_URL=postgres://... npm test
npm run typecheck && npm run lint && npm run build
```

## Environment

Copy `.env.example` to `.env.local` and fill it in. Migrations are in `supabase/migrations/` (run in order);
`supabase/cron.sql` schedules the 5-minute job after deploy.
