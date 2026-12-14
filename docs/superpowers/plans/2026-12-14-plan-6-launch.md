# Plan 6 — Launch (own-band trial, then public sign-up) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the app live for our band, then harden it so other bands can sign up safely.

**Architecture:** Stage 1 is operations (merge stacked PRs, cloud go-live, smoke test). Stage 2 is
three SQL migrations (RLS/RPC fixes, private realtime channel, global AI ceiling), small server/UI
changes that follow them, and a public landing page at `/`. Trial bugs the user reports are fixed
between the stages, each as its own commit.

**Tech Stack:** Next.js 16 (`src/proxy.ts`, not middleware), Supabase (Postgres RLS, pgTAP via
`npm run test:db`, Realtime broadcast), Vitest (`npm test`), Turkish UI copy in `src/lib/i18n/tr.ts`.

**Spec:** `docs/superpowers/specs/2026-12-14-plan-6-launch-design.md` (phase 6 of
`docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md`).

## Global Constraints

- Code, comments, docs, commit messages in English; UI copy Turkish (in `tr.ts`).
- AI day boundary is Europe/Berlin (`public.berlin_day`); per-team limits stay free 10 / pro 100.
- Free plan stays 3 songs / 500 MB; `pro` stays a manual DB flag; no payments, no in-app feedback.
- Every SQL function: `security definer set search_path = ''` where it reads protected tables.
- Merging PRs and pushing to the user's GitHub/Vercel are outward-facing: ask the user first.
- Branch: `plan-6-launch` from `plan-5-ai` (stacked like earlier plans); PR base becomes `main`
  once #1–#4 are merged.

## Review Focus

1. A member removed from a team keeps an open page: they must stop receiving that team's realtime
   signals and must not delete rows (Task 3 policy test with a departed member; Task 4 stranger test).
2. Deleting a trashed song's section/lyric/recording/comment through the API must fail, while the
   nightly purge (runs as `postgres`) still deletes them (Task 3 tests both).
3. Global AI ceiling hit while the team still has quota: the user sees the "global" message, not the
   team-limit dialog, and nothing is counted (Task 5 unit + pgTAP).
4. Signed-out visitor at `/` sees the landing page; signed-out visitor at `/t/...` is still sent to
   `/login` (Task 6 `isPublicPath` tests).
5. Realtime: another member's delete (and the cron purge) refreshes open pages without a client relay
   (Task 4 trigger test; manual two-browser check).

---

## Stage 1 — Trial

### Task 1: Merge, go live, smoke test (operations)

**Files:**
- Modify: `docs/deploy.md` (new section "Go live checklist")

- [ ] **Step 1: Ask the user to approve merging PRs #1 → #2 → #3 → #4 into `main`** (in that order;
  after #1 merges delete branch `plan-2-songs` so #2 retargets to `main`, same for each next one).
  Use `"C:/Program Files/GitHub CLI/gh.exe" pr merge <n> --merge --delete-branch`. Run
  `npm test` and `npm run test:db` on `main` afterwards; expected: all green.
- [ ] **Step 2: Add "Go live checklist" to `docs/deploy.md`** — ordered steps for the user:
  `supabase db push` (all migrations up to `20261214000008`), Vercel env vars
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `CRON_SECRET`, `AI_PROVIDER=gemini`, `AI_API_KEY`, `AI_MODEL`), auth redirect URLs, then after the
  owner creates the band's team:
  `update public.teams set plan = 'pro' where id = '<team id from the URL /t/<id>>';`
  Commit on `plan-6-launch` (already created with this plan): `docs: go-live checklist`.
- [ ] **Step 3: User performs the checklist.** Claude waits; does not touch the user's cloud accounts.
- [ ] **Step 4: Smoke test on the live URL** (Playwright browser tools, user signs in themselves —
  never type their credentials): create song → add section → chords → record/upload a take → play
  full song → AI explain once → settings page shows "Pro". Report each step pass/fail.
- [ ] **Step 5: Trial.** Bugs the user relays are fixed one commit each on `plan-6-launch`
  (systematic-debugging, test first). Stage 2 can proceed in parallel.

---

## Stage 2 — Before opening sign-up

### Task 2: Sync branch

- [ ] If Task 1 Step 1 merged the PRs, `git rebase main` on `plan-6-launch` (docs-only commits so
  far); otherwise keep it on `plan-5-ai`.

### Task 3: RLS/RPC hardening (M-1, M-2, M-3, R-5)

**Files:**
- Create: `supabase/migrations/20261214000009_launch_hardening.sql`
- Test: `supabase/tests/launch_hardening.test.sql` (fixtures copied from `ai_usage.test.sql`: owner
  a1, member a2, stranger a4; plus a departed member a3 inserted into `team_members` then deleted)

**Interfaces:**
- Produces: `public.section_song_trashed(p_section uuid) returns boolean` (security definer, stable);
  `finish_recording` raises `not_member` / `song_trashed`.

- [ ] **Step 1: Write failing pgTAP tests**
  - a2 deletes own section of a trashed song → 0 rows deleted (`throws_ok` not needed; check
    `is((select count(*) from sections where id = ...), 1)` after the delete).
  - Same for own lyric idea, own recording, own comment of a trashed song.
  - a3 (departed, still `created_by`/`author_id`) deletes own section / lyric / comment of a live
    song → still exists.
  - a2 deletes own section of a live song → gone (regression).
  - As `postgres`, `select public.purge_trash()` with a song trashed 31 days ago → its sections gone.
  - `has_function_privilege('authenticated', 'public.team_song_limit(uuid)', 'execute')` is false.
  - a2 calls `finish_recording` on own pending take of a trashed song → `throws_ok(..., 'song_trashed')`;
    a3 (departed author) → `throws_ok(..., 'not_member')`.
- [ ] **Step 2: Run** `npm run test:db` — expected: the new assertions FAIL.
- [ ] **Step 3: Write the migration**
  - `section_song_trashed(p_section)`: true when the section's song has `deleted_at is not null`.
  - Recreate delete policies `sections_delete`, `lyric_ideas_delete`, `recordings_delete`,
    `comments_delete` as: `public.is_team_member(team_id) and not <trashed check> and (<existing
    author/owner condition>)` — sections use `public.song_is_trashed(song_id)`, the others
    `public.section_song_trashed(section_id)`.
  - `revoke execute on function public.team_song_limit(uuid) from public, anon, authenticated;`
    (the song-limit trigger and `team_usage` are security definer, unaffected). Regenerate
    `src/lib/supabase/database.types.ts` if the project does so (check `package.json`/docs); else
    leave it.
  - `create or replace function public.finish_recording` — after the author check add membership
    (`not_member`) and trashed-song (`song_trashed`) checks; rest unchanged.
- [ ] **Step 4: Run** `npm run test:db` — expected: all PASS (including old suites).
- [ ] **Step 5: Commit** `fix: delete and finish_recording respect membership and trash`.

### Task 4: Private team realtime channel (M-4, R-4, cron deletes)

**Files:**
- Create: `supabase/migrations/20261214000010_private_realtime.sql`
- Test: `supabase/tests/realtime.test.sql`
- Modify: `src/features/realtime/realtime-refresher.tsx`, `src/components/recordings/comments.tsx`,
  `src/components/recordings/recording-item.tsx`

**Interfaces:**
- Produces: topic format `team:<team uuid>`, event `changed`, empty payload, private channel.
  `public.topic_team_id(p_topic text) returns uuid` (null unless the topic is `team:` + valid uuid).

- [ ] **Step 1: Check prerequisites** — in the test DB, `select to_regprocedure('realtime.send(jsonb,text,text,boolean)')`
  is not null and `realtime.messages` exists. If not, stop and report (local realtime disabled).
- [ ] **Step 2: Write failing pgTAP tests**
  - Insert a section as a2 → `realtime.messages` has a row with `topic = 'team:<Band id>'`,
    `event = 'changed'`, `private = true`.
  - Delete as `postgres` (purge path) → another such row.
  - As a2 with `set local request.jwt.claims` incl. topic: a2 can select the Band message, a4
    cannot; a3 (departed) cannot. (Realtime evaluates `realtime.topic()` from
    `realtime.topic` setting: `set local realtime.topic = 'team:<id>'`.)
  - `topic_team_id('team:not-a-uuid')` is null; `topic_team_id('team:<uuid>')` = uuid.
  - `public.songs` is no longer in publication `supabase_realtime` (`pg_publication_tables`).
- [ ] **Step 3: Run** `npm run test:db` — expected FAIL.
- [ ] **Step 4: Write the migration**
  - `topic_team_id` (immutable, regex `^team:[0-9a-f-]{36}$`).
  - Trigger function `public.broadcast_team_change()` (security definer): `perform realtime.send('{}'::jsonb,
    'changed', 'team:' || coalesce(new.team_id, old.team_id)::text, true); return null;` — row-level
    `after insert or update or delete` on songs, sections, lyric_ideas, recordings, comments, activity.
  - Policy `team_members_receive` on `realtime.messages` for select to authenticated using
    `extension = 'broadcast' and public.is_team_member(public.topic_team_id(realtime.topic()))`.
    No insert policy (clients cannot send).
  - `alter publication supabase_realtime drop table` the six tables.
- [ ] **Step 5: Run** `npm run test:db` — expected PASS.
- [ ] **Step 6: Client** — `realtime-refresher.tsx`: `supabase.channel(\`team:${teamId}\`, { config: { private: true } })`,
  only the `broadcast`/`changed` listener (debounced refresh as now), keep `setAuth` before
  `subscribe`. Delete `announceTeamChange`, `TEAM_CHANGED_EVENT`, the relay, and their two callers.
  Run `npm test` and `npx tsc --noEmit` — expected clean.
- [ ] **Step 7: Manual check** — `npm run dev`, two browsers (two users of one team): a change and a
  delete in one refresh the other within ~1 s. Report the result.
- [ ] **Step 8: Commit** `feat: private team realtime channel via DB broadcast`. Note in
  `docs/deploy.md`: Supabase Dashboard → Realtime settings → disable "Allow public access" is
  optional; private channels need no extra setting.

### Task 5: AI global daily ceiling + trashed-song guard

**Files:**
- Create: `supabase/migrations/20261214000011_ai_global_limit.sql`
- Modify: `supabase/tests/ai_usage.test.sql`, `src/features/ai/explain.ts`,
  `src/components/theory/ai-explain.tsx`, `src/lib/i18n/tr.ts`, `tests/unit/ai-explain.test.ts`,
  `docs/deploy.md`

**Interfaces:**
- Produces: `public.global_ai_limit() returns int` (= **200**); `reserve_ai_call` raises
  `ai_global_limit_reached`; `ExplainResult` error union gains `'busy'`; `tr.ai.busy`.

- [ ] **Step 1: Failing pgTAP** (append to `ai_usage.test.sql`): as postgres
  `create or replace function public.global_ai_limit() returns int language sql as 'select 1';`
  (rolled back with the test), insert one `ok` row for team Other today, then as a2
  `throws_ok('select public.reserve_ai_call(...)', 'ai_global_limit_reached')` and no new row added.
  Also: with global limit 0 but team quota exhausted → still `ai_limit_reached` (team check first).
- [ ] **Step 2: Failing unit tests** in `tests/unit/ai-explain.test.ts`:
  - reserve throws `Error('ai_global_limit_reached')` → `{ ok: false, error: 'busy' }`.
  - `loadSong` returns a song with `deleted_at` set → `{ ok: false, error: 'forbidden' }` and
    `reserve` not called.
- [ ] **Step 3: Run** `npm test` and `npm run test:db` — expected FAIL.
- [ ] **Step 4: Migration** — `global_ai_limit()`; index `ai_usage (day)`; `create or replace
  reserve_ai_call`: after the team count check, `pg_advisory_xact_lock(hashtext('ai_usage:global'))`
  and the same count rule (`ok` or pending < 2 min) across all teams for `v_day`; over the limit →
  `raise exception 'ai_global_limit_reached'`. Lock order team → global everywhere.
- [ ] **Step 5: Code** — `explain.ts`: return `forbidden` when `detail.song.deleted_at`; map
  `ai_global_limit_reached` → `busy` (check it before `ai_limit_reached`). `ai-explain.tsx`:
  `busy` → `toast(tr.ai.busy)`. `tr.ai.busy = 'Bugünlük AI kotası doldu. Yarın tekrar dene.'`
- [ ] **Step 6: Run** `npm test`, `npm run test:db`, `npx tsc --noEmit` — expected PASS.
- [ ] **Step 7: Docs + commit** — `docs/deploy.md`: how to change the ceiling
  (`create or replace function public.global_ai_limit() ... 'select <n>'` in the SQL editor) and that
  it should sit below the provider's free daily quota. Commit `feat: global daily AI ceiling`.

### Task 6: Public landing page

**Files:**
- Create: `src/lib/public-paths.ts`, `tests/unit/public-paths.test.ts`, `src/components/landing.tsx`
- Modify: `src/proxy.ts`, `src/app/page.tsx`, `src/lib/i18n/tr.ts`

**Interfaces:**
- Produces: `isPublicPath(path: string): boolean` — exact `/` plus the current `PUBLIC_PATHS`
  (`/login`, `/auth`, `/api/cron`, each exact or as `<p>/` prefix).

- [ ] **Step 1: Failing unit tests**: `/` true; `/login`, `/auth/callback`, `/api/cron/purge` true;
  `/t/abc`, `/onboarding`, `/loginx`, `/invite/x` false. (Check `/invite` is currently non-public in
  `proxy.ts` and keep its behaviour exactly.)
- [ ] **Step 2: Run** `npm test` — FAIL. **Step 3:** implement `isPublicPath`, use it in `proxy.ts`.
- [ ] **Step 4: Landing** — `page.tsx`: signed-out → render `<Landing />` instead of
  `redirect('/login')`; signed-in flow unchanged. `Landing` (server component, existing tokens and
  `Button`, mobile-first, single screen): heading `tr.landing.title`, a 3-item list, a primary link
  button to `/login`. Copy in `tr.landing`:
  - title: `Grubunun şarkıları tek yerde`
  - lead: `Ses kayıtları, söz fikirleri, akorlar ve yorumlar; bölüm bölüm, tüm grup için.`
  - points: `Prova anında telefondan kaydet, kayıt kaybolmasın.` /
    `Her bölümde akor, söz ve seçilen kaydı yan yana gör.` /
    `Armoni asistanı akor önerir, nedenini anlatır.`
  - free: `Ücretsiz: 3 şarkı, 500 MB kayıt, günde 10 AI önerisi.`
  - cta: `Giriş yap / kaydol`
- [ ] **Step 5: Verify** — `npm test`, `npx tsc --noEmit`, `npm run lint`; `npm run dev` and open `/`
  signed out (landing, mobile width 390 px too) and `/t/x` signed out (→ `/login`). Screenshot.
- [ ] **Step 6: Commit** `feat: public landing page`.

### Task 7: Open-sign-up wrap-up

- [ ] **Step 1:** Ask the user for the contact e-mail for `NEXT_PUBLIC_CONTACT_EMAIL`; they set it in
  Vercel; add it to `.env.local` only if they say so.
- [ ] **Step 2:** `docs/deploy.md` "Before opening sign-up": migrations 09–11 need `supabase db push`;
  replace the contact-email note with a checklist (db push, contact email, AI ceiling value).
  Mark M-1..M-4, R-4, R-5 and plan-5 #2, #7 as done in their followup files.
- [ ] **Step 3:** Full verification: `npm test`, `npm run test:db`, `npx tsc --noEmit`, `npm run lint`,
  `npm run build`. Commit `docs: plan 6 launch notes`, push, open PR (base `main`, or `plan-5-ai`
  if #4 is not merged yet).
