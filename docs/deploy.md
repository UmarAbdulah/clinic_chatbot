# Deploying FloeAI Clinic

Do the steps in order. Each ends with **Check**: don't move on until it passes.
To try the product first, without any accounts, see "Run it on your computer" in the README.

## 1. Supabase (database and logins)

1. Create a project at supabase.com. Region: **London (eu-west-2)**. Save the database password.
2. **SQL Editor**: run each file in `supabase/migrations/` in number order (0001 first).
   **Check:** *Table Editor* shows `clinics`, `appointments`, `messages` and the rest; `message_rates` has 4 rows.
3. **Project Settings → Data API: turn the Data API off.** The app talks to the database directly and only uses Supabase for logins.
   **Check:** opening `https://<project>.supabase.co/rest/v1/clinics?apikey=<anon key>` does not return data.
4. **Authentication → Sign In / Providers:** turn **off** "Allow new users to sign up". Accounts are created by invitation only.
5. **Authentication → URL Configuration:** Site URL = your app address (step 2). Add `<APP_URL>/auth/callback` to Redirect URLs.
6. **Authentication → Emails → SMTP:** set up your own email provider. Supabase's built-in sender only allows a few emails an hour.
7. **Authentication → Emails → Templates:** change the link in these two templates so it works on any device:
   - *Invite user:* `<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite">Accept the invitation</a>`
   - *Magic Link:* `<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email">Sign in</a>`
8. **Authentication → Users → Add user:** your own FloeAI admin email with a strong password (tick "Auto confirm"). Then in the SQL Editor:
   ```sql
   insert into platform_admins (user_id) select id from auth.users where email = 'you@floeai.dev';
   ```
   **Check:** `select count(*) from platform_admins;` returns 1.

*Optional demo data:* first add users `admin@floeai.dev` and `owner@sunrise.test` the same way, then run `supabase/seed.sql`.
Don't run it on a database that real clinics use.

## 2. Vercel (the app)

1. Import the repository. The region is already set to London (`lhr1`) in `vercel.json`.
2. Add these environment variables (Production):

| Name | Value |
|---|---|
| `DATABASE_URL` | Supabase → Connect → **Transaction pooler** string (port 6543) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API (secret: used only to send invitations) |
| `META_APP_SECRET` | From step 4 |
| `META_VERIFY_TOKEN` | Any long random string you choose |
| `TOKEN_ENCRYPTION_KEY` | `openssl rand -base64 32` — keep a safe copy; losing it means re-entering every clinic's token |
| `CRON_SECRET` | Another long random string |
| `APP_URL` | The public address, no trailing slash, e.g. `https://clinic.floeai.dev` |

3. Deploy.
   **Check:** `<APP_URL>/login` loads and your admin account can sign in and sees "Clinics".

## 3. The 5-minute scheduled job (reminders, offer expiry, message clean-up)

1. Supabase → **Database → Extensions**: enable `pg_cron` and `pg_net`.
2. Open `supabase/cron.sql`, replace `<APP_URL>` and `<CRON_SECRET>` with the real values, run it in the SQL Editor.
   **Check:** after 5–10 minutes, `select status_code from net._http_response order by created desc limit 3;` shows `200`.
   A `401` means the secret doesn't match the one in Vercel.

## 4. Meta app (once, for all clinics)

1. developers.facebook.com → create a **Business** app → add the **WhatsApp** product.
2. Copy **App settings → Basic → App secret** into `META_APP_SECRET` in Vercel and redeploy.
3. **WhatsApp → Configuration → Webhook:** Callback URL `<APP_URL>/api/whatsapp/webhook`, Verify token = `META_VERIFY_TOKEN`.
   Subscribe to the **messages** field.
   **Check:** Meta accepts the webhook (it turns green).

## 5. Each clinic

The clinic owns its WhatsApp Business Account (WABA) and pays Meta directly.

1. In the admin panel: **New clinic** (this emails the owner an invitation).
   The owner adds doctors and hours under **Settings**. The clinic can be demonstrated in the **Simulator** straight away.
2. The clinic, in its Meta Business Manager: create the WABA, add the phone number and a payment method, and give FloeAI access.
   The number must not be in use in the normal WhatsApp app.
3. Create a **system user** with access to that WABA and generate a **permanent** token with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
4. Connect the FloeAI app to the clinic's account (needed for incoming messages):
   ```bash
   curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/subscribed_apps" -H "Authorization: Bearer <TOKEN>"
   ```
   **Check:** the reply is `{"success":true}`.
5. Submit the three templates in `docs/whatsapp-templates.md`. Approval takes hours to days.
6. Admin panel → the clinic: save phone number ID, WABA ID and token; send a message from your phone to the clinic's number;
   then **Send test message**; tick each approved template; **Go live**.
   **Check:** send "hi" from your phone and get the menu back; book, then see it on the clinic's Today or Calendar screen.

## Before the first paying clinic

- Have a lawyer review `docs/dpa-template.md` and `docs/privacy-notice.md`.
- Check Meta's current prices and update **Message rates** in the admin panel.
- Turn on database backups (a paid Supabase plan).
