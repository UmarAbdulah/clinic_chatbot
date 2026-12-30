# FloeAI Clinic

WhatsApp booking, reminders and smart waitlist for clinics (UK). One Next.js app + Supabase.

- Design: `docs/specs/2026-12-28-clinic-automation-design.md`
- Build plan: `docs/superpowers/plans/2026-12-28-clinic-automation.md`
- Deploy guide: `docs/deploy.md` · Templates: `docs/whatsapp-templates.md`
- Legal drafts: `docs/dpa-template.md`, `docs/privacy-notice.md`

## Run it on your computer

Needs Node 22, PostgreSQL 16 (`brew install postgresql@16`) and nothing else — no Supabase or Meta account.

```bash
npm install
npm run dev:local                 # http://localhost:3000
npm run dev:local -- --reset      # start again with fresh demo data
```

| Sign in as | Password | What you see |
|---|---|---|
| `owner@sunrise.test` | `demo1234` | Sunrise Clinic, including Settings |
| `staff@sunrise.test` | `demo1234` | Front-desk view |
| `admin@floeai.dev` | `demo1234` | FloeAI admin panel (cannot open clinic dashboards or patient data) |

Open **Simulator** and type `hi`. To see a front-desk booking's confirmation there, say `hi` from that number first, then book it
for the same number. Data is kept in `.local/`. Invitations are printed in the terminal.

`dev:local` uses a small stand-in for Supabase Auth (`scripts/dev-local.mjs`). It is for your machine only and is not part of
the deployed app.

## Tests

```bash
npm test               # unit + database tests (starts a throwaway Postgres)
npm run test:e2e       # books through the simulator in Google Chrome, on ports 3100/54339/54331
npm run typecheck && npm run lint && npm run build
```

`npm test` looks for Postgres in `/usr/lib/postgresql/16/bin`. Elsewhere:
`LC_ALL=en_US.UTF-8 PG_BIN=/usr/local/opt/postgresql@16/bin npm test` (Intel Mac) or
`PG_BIN=/opt/homebrew/opt/postgresql@16/bin` (Apple silicon). Run `npm run build` once before `typecheck` on a fresh clone.

## Using real Supabase for development

Copy `.env.example` to `.env.local`, fill it in, run the migrations in `supabase/migrations/`, then `npm run dev`.
