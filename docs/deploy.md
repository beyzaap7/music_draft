# Deploy guide

Production runs on **Vercel** (Next.js) and **Supabase cloud** (Postgres + Auth). Region: Frankfurt (`eu-central-1`).

## Go live checklist

Do these in order; details are in the numbered sections below.

1. `npx supabase db push`, then `npx supabase migration list`: every local migration is on the remote (§1).
2. Dashboard → Database → Extensions: `pg_cron` is enabled (§1).
3. Auth: Site URL + Redirect URLs, both email templates, custom SMTP (§2).
4. Vercel: all environment variables from the table, with `AI_PROVIDER=gemini` and a real `AI_API_KEY` (§3).
   Redeploy after changing variables.
5. Open the live URL, sign in, create the band's team. Copy the team id from the address bar
   (`/t/<team-id>`) and mark it pro in the SQL editor:
   `update public.teams set plan = 'pro' where id = '<team-id>';`
6. Settings page (`Ayarlar`) shows the Pro limits. Run the smoke test (§4), then invite the band.

## 1. Database

Either let the Supabase GitHub integration apply `supabase/migrations` on every push to `main`
(Dashboard → Project Settings → Integrations → GitHub → enable "Deploy to production"), or push manually:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>   # asks for the database password
npx supabase db push
```

The migrations enable `pg_cron` (daily purge of songs trashed over 30 days) and add the song
tables to the `supabase_realtime` publication. If `db push` fails on `pg_cron`, enable it first under
Dashboard → Database → Extensions, then push again.

Every merge that adds a file to `supabase/migrations` needs this step again (or the GitHub
integration). Plan 5 (AI layer) adds `20261214000008_ai_usage.sql` (`ai_usage` table, `reserve_ai_call`,
`finish_ai_call`, `team_usage`); without it "AI ile açıkla" fails and the settings page shows 404.
Plan 4 (theory engine) adds `20261214000007_section_tags.sql`: the section tag columns
(`melody_range`, `rhythm_density`), the updated `save_field` and `apply_section_chords`. Deploying the app
without it breaks song pages: the sections query selects the new columns, fails, and every song
shows no sections; "Uygula" also fails. Check with
`npx supabase migration list` that local and remote match.

Never change `teams.plan` from the app; set a team to pro by hand in the SQL editor:

```sql
update public.teams set plan = 'pro' where id = '<team-id>';
```

## 2. Auth settings (Dashboard → Authentication)

- **URL Configuration**
  - Site URL: `https://<vercel-domain>`
  - Redirect URLs: `https://<vercel-domain>/**`
  - The Site URL must be exactly the same origin as `NEXT_PUBLIC_SITE_URL` (same scheme, same `www` or no `www`).
    Otherwise the invite token is dropped after sign-in and the invitee lands on onboarding instead of the invite page.
- **Email Templates** — magic links must use the token-hash link so they work in any browser
  (invites are opened on the invitee's device). Set both **Magic Link** and **Confirm signup**:
  - Subject: `Giriş bağlantın`
  - Body: copy `supabase/templates/magic_link.html`
- **SMTP** — the built-in mailer allows only a few emails per hour. Before inviting the band,
  configure a custom SMTP provider (e.g. Resend, Postmark) under Project Settings → Authentication → SMTP.

## 3. Vercel

1. Import the GitHub repository in Vercel (framework: Next.js, default build settings).
2. Environment variables (Production and Preview):

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → anon / publishable key |
| `NEXT_PUBLIC_SITE_URL` | `https://<vercel-domain>` (used in email links) |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → service_role / secret key. **Server only**: never prefix with `NEXT_PUBLIC_`. Used only to delete audio files of deleted recordings. |
| `CRON_SECRET` | A long random string (e.g. `openssl rand -hex 24`). Vercel sends it to the cron route. |
| `AI_PROVIDER` | `gemini` (default) or `groq`. **Server only.** Never `fake` in production. |
| `AI_API_KEY` | Gemini: Google AI Studio → Get API key (free tier). Groq: console.groq.com → API keys. Empty = AI explanations off (buttons hidden). **Server only.** |
| `AI_MODEL` | Optional model override (defaults: `gemini-2.5-flash`, `llama-3.3-70b-versatile`). |

`vercel.json` schedules `/api/cron/storage-cleanup` daily at 03:30 UTC (Hobby plan allows daily crons).
It removes audio files of recordings that were deleted (directly, by trash purge or as expired uploads).

## 4. Smoke test

On the live URL: sign in with your email → create a team → invite a band member →
they open the email, press "Katıl" and see the team in their sidebar.

## Before opening sign-up to other bands

- Set `NEXT_PUBLIC_CONTACT_EMAIL` (Vercel env + `.env.local`). It powers the "Bize yaz"
  link in the song-limit dialog; while empty the link is hidden. Left empty on purpose
  while only our own band uses the app.

## Local development

```bash
npx supabase start          # needs Docker Desktop
cp .env.local.example .env.local   # fill the anon + service_role keys printed by `supabase start`, any CRON_SECRET
npm run dev
npm test && npm run test:db && npm run test:e2e
```
