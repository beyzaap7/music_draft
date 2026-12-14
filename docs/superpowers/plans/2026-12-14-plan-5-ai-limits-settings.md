# Plan 5 – AI Explanation Layer + Limits + Team Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each harmony-assistant suggestion gets an "AI ile açıkla" button that returns a Turkish explanation plus up to two style/lyric-based variation ideas from a free AI model, counted against a per-team daily limit (Berlin day, only successful answers); a team settings page shows members, plan and usage (songs x/3, storage, AI today) and the training-data notice.

**Architecture:** The AI never computes theory: the server reloads the section through RLS, re-runs the Plan 4 engine (`suggestFor`, `analyzeSong`, `contrastScore` are pure TS) and sends only that engine output plus the selected lyric to a provider behind one adapter (`AI_PROVIDER=gemini|groq|fake`, plain `fetch`, no SDK). The daily limit is enforced in Postgres with a reserve → finish pair of security-definer functions on a new `ai_usage` table, so concurrent clicks cannot overrun the limit and failed calls are not counted. A single `team_usage` RPC feeds the settings page.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching pages/actions), Supabase (migration + pgTAP), Gemini / Groq REST APIs, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md` (§1 limits, §5 "AI katmanı", §6 screens 4–5, §8 "AI limiti", "Yetkiler"). Earlier plan: `docs/superpowers/plans/2026-12-14-plan-4-theory-engine.md`.

## Global Constraints

- Repo files in English; user-facing copy only in `src/lib/i18n/tr.ts` (new blocks `tr.ai`, `tr.settings`; exact strings in Task 4/5).
- Branch: `plan-5-ai`, created from `plan-4-theory` (PRs #1–#3 still open; stacked).
- Limits (spec §1, §8): free **10**, pro **100** successful AI answers per team per day; day boundary = midnight **Europe/Berlin**. Only successful answers count. Values live in `PLAN_LIMITS` (already there) and mirrored in one SQL function `team_ai_limit_internal`.
- "AI hesap yapmaz": the prompt contains the engine's chords, key, fit labels and contrast; the model is told not to propose new chord symbols. Its text is shown as plain text (never HTML/markdown rendering) and is never applied to the song.
- The client sends only IDs + suggestion kind + an optional style word; it never sends chords or prompt text.
- Provider is chosen by env: `AI_PROVIDER` (`gemini` default, `groq`, `fake`), `AI_API_KEY`, optional `AI_MODEL` (defaults: gemini `gemini-2.5-flash`, groq `llama-3.3-70b-versatile`). No key and not `fake` → AI is "off": buttons hidden, panel shows `tr.ai.off`. Server-only env (never `NEXT_PUBLIC_`).
- Training-data notice (spec §5, §8) shown on the settings page for all plans and once under the AI button area.
- Permissions: every member may use AI and view settings; only the owner removes members (existing `RemoveMemberButton`). Making a team 'pro' stays manual in the DB.
- a11y from Plan 1: contrast ≥ 4.5:1, touch targets ≥ 44 px, usable at 375 px; AI result region `aria-live="polite"`.
- Local toolchain: Docker CLI at `%LOCALAPPDATA%/Programs/DockerDesktop/resources/bin` (prepend to PATH before `supabase`). After the migration: `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`.

## Review Focus

1. Double-click / two members clicking at the 10th call → at most 10 counted, the extra request gets `limit` without calling the provider (Task 1 pgTAP: reserve beyond limit raises `ai_limit_reached` while pending rows count).
2. Provider timeout, 429, malformed JSON or empty text → user sees `tr.ai.failed`, the usage row is released, count unchanged (Task 3 tests on `explainSuggestion` core with a failing fake provider).
3. Call at 00:30 Berlin (23:30 UTC the day before) → counted on the new Berlin day (Task 1 pgTAP on `berlin_day`).
4. Section edited by someone else between page load and click (suggestion kind no longer produced) → `stale` result, no provider call, no count (Task 3 test).
5. Model reply contains `<script>`, markdown or very long text → rendered as plain text, each field trimmed to its cap (Task 2 test on `parseAiReply`).

---

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261214000008_ai_usage.sql` | `ai_usage` table, RLS, `berlin_day`, `team_ai_limit_internal`, `reserve_ai_call`, `finish_ai_call`, `team_usage` |
| `supabase/tests/ai_usage.test.sql` | pgTAP |
| `src/lib/ai/provider.ts` | `AiProvider` type, `getProvider()` from env, Gemini/Groq/fake adapters |
| `src/lib/ai/prompt.ts` | `buildPrompt(ctx)`, `parseAiReply(text)` (pure) |
| `src/features/ai/explain.ts` | `runExplain(deps, input)` – core flow with injected db/provider (unit-tested) |
| `src/features/ai/actions.ts` | `'use server'` `explainSuggestion(input)` wiring real deps |
| `src/features/teams/usage.ts` | `getTeamUsage(teamId)` |
| `src/components/theory/ai-explain.tsx` | button + result + limit dialog trigger |
| `src/app/t/[teamId]/settings/page.tsx` | settings screen |
| Modify: `src/components/theory/harmony-assistant.tsx`, `src/components/songs/limit-dialog.tsx`, `src/components/app-sidebar.tsx`, `src/app/t/[teamId]/s/[songId]/page.tsx`, `src/lib/i18n/tr.ts`, `.env.local.example`, `docs/deploy.md`, `playwright.config.ts` | wiring |
| `tests/unit/ai-prompt.test.ts`, `tests/unit/ai-provider.test.ts`, `tests/unit/ai-explain.test.ts` | Vitest |
| `e2e/ai-settings.spec.ts` | Playwright |

---

### Task 1: `ai_usage` table and limit functions

**Files:**
- Create: `supabase/migrations/20261214000008_ai_usage.sql`, `supabase/tests/ai_usage.test.sql`
- Modify: `src/lib/supabase/database.types.ts` (generated)

**Interfaces:**
- Produces (SQL, all `security definer set search_path = ''`, granted to `authenticated` only):
  - `berlin_day(ts timestamptz) returns date` – `(ts at time zone 'Europe/Berlin')::date`, immutable.
  - `team_ai_limit_internal(p_team uuid) returns int` – `case plan when 'pro' then 100 else 10 end`; not granted to clients.
  - `reserve_ai_call(p_team uuid) returns uuid` – raises `not_member` / `ai_limit_reached`; otherwise inserts `ai_usage(team_id, user_id=auth.uid(), day=berlin_day(now()), status='pending')` and returns its id. Counts rows of today with `status='ok'` or (`status='pending'` and `created_at > now() - interval '2 minutes'`). Serialise per team with `pg_advisory_xact_lock(hashtext(p_team::text))`.
  - `finish_ai_call(p_id uuid, p_ok boolean) returns void` – only the row's own `user_id`; `p_ok` → `status='ok'`, else delete the row.
  - `team_usage(p_team uuid) returns jsonb` – member-checked; `{"plan", "songs": {"used","limit"}, "storage": {"used","limit"}, "ai": {"used","limit"}}`; songs = non-deleted songs, storage = `team_storage_used(p_team)`, limits from `team_song_limit` / `team_storage_limit_internal` / `team_ai_limit_internal` (null = unlimited), ai.used = today's `ok` rows.
- Table `ai_usage(id uuid pk default gen_random_uuid(), team_id uuid not null references teams on delete cascade, user_id uuid not null references auth.users on delete cascade, day date not null, status text not null check (status in ('pending','ok')), created_at timestamptz not null default now())`, index `(team_id, day)`. RLS on; members `select` own team rows; no insert/update/delete policies.

- [ ] **Step 1: Branch** — `git switch -c plan-5-ai`.

- [ ] **Step 2: Write the failing pgTAP test** `supabase/tests/ai_usage.test.sql` (fixture style of `recordings.test.sql`: owner a1 + member a2 in free team Band, stranger a4 in team Other):
  - `berlin_day('2026-12-14 23:30:00+00') = '2026-12-15'` and `berlin_day('2026-07-14 21:59:00+00') = '2026-07-14'`.
  - as a2: 10 × `reserve_ai_call(Band)` succeed (finish half with `true`, leave half pending) → 11th `throws_ok(..., 'ai_limit_reached')`.
  - `finish_ai_call(id, false)` on a pending row frees one slot → next reserve succeeds.
  - pending rows older than 2 minutes (update `created_at` as postgres) do not count.
  - as a4: `reserve_ai_call(Band)` throws `not_member`; `select count(*) from ai_usage` sees 0 rows of Band.
  - a1 cannot `finish_ai_call` a2's row (row unchanged).
  - direct `insert into ai_usage` as a2 fails (RLS).
  - `team_usage(Band) -> 'ai' ->> 'limit' = '10'`, `->> 'used'` equals the `ok` count; after `update teams set plan='pro'` limit = `100` and `songs ->> 'limit'` is null.

- [ ] **Step 3: Run it to verify it fails** — `npx supabase test db` → FAIL (functions missing).

- [ ] **Step 4: Write the migration** with the interfaces above; `revoke all ... from public, anon` on every new function, `grant execute` to `authenticated` for `berlin_day`, `reserve_ai_call`, `finish_ai_call`, `team_usage`.

- [ ] **Step 5: Run** — `npx supabase db reset && npx supabase test db` → all PASS. Regenerate types.

- [ ] **Step 6: Commit** — `git commit -m "feat: ai_usage table with Berlin-day limit"`.

---

### Task 2: Provider adapter and prompt

**Files:**
- Create: `src/lib/ai/provider.ts`, `src/lib/ai/prompt.ts`, `tests/unit/ai-provider.test.ts`, `tests/unit/ai-prompt.test.ts`
- Modify: `.env.local.example`

**Interfaces:**
- Produces:
  - `type AiProvider = { name: 'gemini' | 'groq' | 'fake'; complete(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string> }`
  - `getProvider(env = process.env, fetchImpl = fetch): AiProvider | null` – null when not `fake` and `AI_API_KEY` empty.
  - `type ExplainContext = { keyLabel: string | null; sectionName: string; current: string; suggestion: string; kind: SuggestionKind; fits: { raw: string; fit: string; roman: string | null }[]; contrast: number | null; lyric: string | null; style: string | null }`
  - `buildPrompt(ctx: ExplainContext): { system: string; user: string }`
  - `type AiReply = { explanation: string; variations: string[] }`
  - `parseAiReply(text: string): AiReply | null`

- [ ] **Step 1: Write failing tests**
  - `ai-provider.test.ts`: `getProvider({AI_PROVIDER:'gemini'})` → null; `getProvider({AI_PROVIDER:'fake'})` → name `fake`, `complete` returns a string that `parseAiReply` accepts; gemini with key and a stub `fetchImpl` → request URL contains `models/gemini-2.5-flash:generateContent`, key sent in `x-goog-api-key` header (never in the URL), returns `candidates[0].content.parts[0].text`; groq → POST `https://api.groq.com/openai/v1/chat/completions` with `Authorization: Bearer <key>`, `response_format: {type:'json_object'}`, returns `choices[0].message.content`; non-2xx response → rejects; `AI_MODEL` overrides the default model; unknown `AI_PROVIDER` → null.
  - `ai-prompt.test.ts`: `buildPrompt` user text contains the key label, current and suggested chords, every fit label, contrast number, lyric (truncated to 600 chars) and style (truncated to 60 chars); system text says answer in Turkish, JSON `{"explanation","variations"}`, no new chord symbols. `parseAiReply`: valid JSON → object; JSON inside ```json fences → parsed; missing/empty `explanation` → null; non-JSON → null; `explanation` capped at 800 chars, max 2 variations each capped at 200 chars, non-string variations dropped; `<script>` text kept verbatim (rendering escapes it).

- [ ] **Step 2: Run** — `npx vitest run tests/unit/ai-provider.test.ts tests/unit/ai-prompt.test.ts` → FAIL.

- [ ] **Step 3: Implement** both modules. Gemini body: `{ systemInstruction: {parts:[{text: system}]}, contents: [{role:'user', parts:[{text: user}]}], generationConfig: { responseMimeType: 'application/json', temperature: 0.7, maxOutputTokens: 600 } }` to `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`. Fake returns a fixed JSON reply whose explanation starts with `"Örnek açıklama"` (e2e asserts it). Add to `.env.local.example`:
  ```
  # Server only. AI explanations: gemini (default) | groq | fake. Empty key = AI off.
  AI_PROVIDER=gemini
  AI_API_KEY=
  AI_MODEL=
  ```

- [ ] **Step 4: Run** — same command → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: AI provider adapter and prompt"`.

---

### Task 3: Explain flow (server)

**Files:**
- Create: `src/features/ai/explain.ts`, `src/features/ai/actions.ts`, `tests/unit/ai-explain.test.ts`

**Interfaces:**
- Consumes: Task 1 RPCs, Task 2 `getProvider`/`buildPrompt`/`parseAiReply`, Plan 4 `analyzeSong`, `suggestFor`, `contrastScore`, `chordFit`, `keyLabel`, `parseChordText`, `knownChords`, `toSectionInput` (move it from `section-table.tsx` to `src/lib/theory/analyze.ts` if importing a client component file on the server fails).
- Produces:
  - `type ExplainInput = { teamId: string; songId: string; sectionId: string; compareId: string | null; kind: SuggestionKind; style: string | null }`
  - `type ExplainResult = { ok: true; reply: AiReply; used: number; limit: number } | { ok: false; error: 'off' | 'limit' | 'stale' | 'failed' | 'forbidden' }`
  - `runExplain(deps: ExplainDeps, input: ExplainInput): Promise<ExplainResult>` where `ExplainDeps = { loadSong(teamId, songId): Promise<SongDetail | null>; reserve(teamId): Promise<string>; finish(id, ok): Promise<void>; usage(teamId): Promise<{ used: number; limit: number }>; provider: AiProvider | null; timeoutMs: number }`
  - `explainSuggestion(input: ExplainInput): Promise<ExplainResult>` (server action; deps = `getSong`, RPCs via `createServerClient`, `getProvider()`, `timeoutMs: 15000`).

Order inside `runExplain`: provider null → `off`; song/section not found → `forbidden`; recompute suggestions for the section (selected lyric = the `is_selected` idea, else none) and pick `kind` → missing → `stale`; `reserve` (error message contains `ai_limit_reached` → `limit`, `not_member` → `forbidden`); call provider with `AbortSignal.timeout(timeoutMs)`; parse; on any throw or null parse → `finish(id,false)` and `failed`; else `finish(id,true)` and return reply with fresh usage.

- [ ] **Step 1: Write failing tests** `ai-explain.test.ts` with in-memory fakes (a song fixture: key `Am`, verse `Am F C G`, chorus `F G Am`): success path calls `finish(id,true)` once and returns `ok` with the fake reply; provider rejects → `finish(id,false)`, `failed`; provider returns `"not json"` → `failed`, released; provider hangs → `failed` after `timeoutMs: 20`; `reserve` throws `ai_limit_reached` → `limit`, provider never called; `kind` not produced for the section (e.g. `startElsewhere` when chords have bars) → `stale`, `reserve` never called; provider null → `off`; style is passed into the prompt, lyric of the selected idea only.

- [ ] **Step 2: Run** — `npx vitest run tests/unit/ai-explain.test.ts` → FAIL.

- [ ] **Step 3: Implement** `explain.ts` (no `'use server'`, no Next imports) and the thin `actions.ts`. Validate `style` server-side: trim, ≤ 60 chars, else null.

- [ ] **Step 4: Run** — `npx vitest run` → all PASS; `npx tsc --noEmit` clean.

- [ ] **Step 5: Commit** — `git commit -m "feat: explainSuggestion server flow with usage accounting"`.

---

### Task 4: "AI ile açıkla" in the harmony assistant

**Files:**
- Create: `src/components/theory/ai-explain.tsx`
- Modify: `src/components/theory/harmony-assistant.tsx`, `src/components/songs/limit-dialog.tsx`, `src/app/t/[teamId]/s/[songId]/page.tsx`, `src/lib/i18n/tr.ts`, `playwright.config.ts`

**Interfaces:**
- Consumes: `explainSuggestion`, `ExplainResult` (Task 3).
- Produces: `LimitDialog` gains `reason?: 'songs' | 'ai'` (default `'songs'`, existing callers unchanged); `HarmonyAssistant` gains props `teamId: string; aiEnabled: boolean`; page computes `aiEnabled = getProvider() !== null`.

UI: under the suggestions, one optional "Tarz" text input (`maxLength 60`, placeholder `tr.ai.stylePlaceholder`) shared by all cards; each suggestion card gets a secondary button `tr.ai.explain` (h-11). While pending: `tr.ai.loading`, button disabled. Result below the card in an `aria-live="polite"` region: explanation paragraph + variations list as plain text, plus `tr.ai.usage(used, limit)`. Errors: `limit` → open `LimitDialog reason="ai"`; `stale` → toast `tr.ai.stale` + `router.refresh()`; `failed` / `forbidden` → toast `tr.ai.failed`. When `aiEnabled` is false show only `tr.ai.off` (muted) instead of buttons. One-line notice under the panel when enabled: `tr.ai.trainingNotice`.

Exact copy (`tr.ai`):
```ts
ai: {
  explain: 'AI ile açıkla',
  loading: 'AI düşünüyor…',
  style: 'Tarz (isteğe bağlı)',
  stylePlaceholder: 'ör. daha melankolik, akustik',
  variations: 'Varyasyon fikirleri',
  usage: (used: number, limit: number) => `Bugün ${used}/${limit} AI önerisi kullanıldı`,
  failed: 'AI şu an yanıt veremedi. Hakkından düşülmedi, biraz sonra tekrar dene.',
  stale: 'Bölüm değişmiş, öneriler yenilendi.',
  off: 'AI açıklamaları şu an kapalı.',
  trainingNotice: 'AI açıklamaları ücretsiz bir modelle üretilir; sağlayıcı gönderilen akor ve sözleri eğitimde kullanabilir.',
},
```
`tr.limit` gains: `aiTitle: 'Bugünkü AI hakkı doldu'`, `aiBody: (limit: number) => \`Ekibin bugün ${limit} AI önerisinin hepsini kullandı. Hak her gece yarısı (Berlin saati) yenilenir.\``.

- [ ] **Step 1: Write the failing e2e** `e2e/ai-settings.spec.ts` › `explains a suggestion` using `e2e/helpers.ts` (sign in, team, song with key `Am`, verse `Am F C G`): click first `AI ile açıkla` → text `Örnek açıklama` visible and `Bugün 1/10 AI önerisi kullanıldı`. Set `webServer.env = { AI_PROVIDER: 'fake' }` in `playwright.config.ts` (and document: a dev server already running must be started with `AI_PROVIDER=fake` for e2e).

- [ ] **Step 2: Run** — `npx playwright test e2e/ai-settings.spec.ts` → FAIL.

- [ ] **Step 3: Implement** the component, props wiring, copy, `LimitDialog` reason (`aiBody` needs the limit: pass `limit` prop, default `PLAN_LIMITS.free.aiPerDay`).

- [ ] **Step 4: Add e2e** › `AI limit opens the Pro dialog`: as postgres via the helper's admin client, insert 10 `ok` rows for the team today (`day = berlin_day(now())`), click `AI ile açıkla` → dialog heading `Bugünkü AI hakkı doldu`. (If helpers lack an admin client, add `adminClient()` using `SUPABASE_SERVICE_ROLE_KEY`.)

- [ ] **Step 5: Run** — `npx playwright test e2e/ai-settings.spec.ts e2e/theory.spec.ts` → PASS; `npm run lint` clean.

- [ ] **Step 6: Commit** — `git commit -m "feat: AI explanations in the harmony assistant"`.

---

### Task 5: Team settings page

**Files:**
- Create: `src/features/teams/usage.ts`, `src/app/t/[teamId]/settings/page.tsx`
- Modify: `src/components/app-sidebar.tsx`, `src/lib/i18n/tr.ts`, `e2e/ai-settings.spec.ts`, `docs/deploy.md`

**Interfaces:**
- Consumes: `team_usage` RPC (Task 1), `getTeamContext`, `RemoveMemberButton`, `LimitDialog` copy.
- Produces: `type TeamUsage = { plan: Plan; songs: Meter; storage: Meter; ai: Meter }`, `type Meter = { used: number; limit: number | null }`; `getTeamUsage(teamId: string): Promise<TeamUsage | null>`; `formatMeter(m: Meter, unit: 'count' | 'bytes'): string` exported from `usage.ts` (pure; bytes as MB with one decimal, `null` limit → `tr.settings.unlimited`).

Page sections (all members): **Plan** (`tr.settings.plans[plan]`, and for free the `tr.limit.pro` line + contact link when `NEXT_PUBLIC_CONTACT_EMAIL` is set); **Kullanım** – three rows with a `<meter>`-style bar + text (`Şarkılar 2/3`, `Depolama 12.4 MB / 500 MB`, `AI (bugün) 1/10`), text always present (not colour alone); **Üyeler** – name, owner badge, `role_label`, owner sees `RemoveMemberButton` for non-owners; **Veri** – `tr.ai.trainingNotice`. Sidebar link "Ayarlar" (Settings icon) for every member, above the trash link.

Exact copy (`tr.settings`):
```ts
settings: {
  title: 'Ekip ayarları',
  link: 'Ayarlar',
  plan: 'Plan',
  plans: { free: 'Ücretsiz', pro: 'Pro' },
  usage: 'Kullanım',
  songs: 'Şarkılar',
  storage: 'Depolama',
  aiToday: 'AI (bugün)',
  unlimited: 'sınırsız',
  members: 'Üyeler',
  data: 'Veri',
},
```

- [ ] **Step 1: Write failing tests** — unit `formatMeter` cases in `tests/unit/plans.test.ts` (`{used:2,limit:3}` → `2/3`; bytes `{used: 13002342, limit: 524288000}` → `12.4 MB / 500 MB`; `{used:5,limit:null}` → `5 / sınırsız`); e2e › `settings shows usage`: sign in with a team and one song → open `Ayarlar` from the sidebar → `Şarkılar` row shows `1/3`, `AI (bugün)` shows `0/10`, own name listed under `Üyeler`, training notice visible.

- [ ] **Step 2: Run** — `npx vitest run tests/unit/plans.test.ts && npx playwright test e2e/ai-settings.spec.ts` → FAIL.

- [ ] **Step 3: Implement** usage query, page (inside the existing team layout, so the sidebar stays), sidebar link. Non-member → `notFound()` (layout already does).

- [ ] **Step 4: Run** — full suites: `npx vitest run`, `npx supabase test db`, `npx playwright test`, `npm run lint`, `npx tsc --noEmit` → all PASS.

- [ ] **Step 5: Deploy note** — `docs/deploy.md`: run `supabase db push` for migration `20261214000008`; set `AI_PROVIDER`, `AI_API_KEY` (Gemini key from Google AI Studio, free tier) and optional `AI_MODEL` in Vercel (server env, not `NEXT_PUBLIC_`).

- [ ] **Step 6: Commit** — `git commit -m "feat: team settings page with plan and usage"`.
