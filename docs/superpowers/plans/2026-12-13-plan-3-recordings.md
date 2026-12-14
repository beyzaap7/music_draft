# Plan 3 – Recordings, Playback, Full-Song Listening, Comments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members record audio in the browser (phone included) or upload a file into a section, never lose a take when the network or the tab fails, mark one recording per section as selected, listen to the whole song as the chain of selected recordings, and comment on a section or on a moment of a recording ("0:12").

**Architecture:** Same as Plans 1–2: rules live in Postgres (RLS, column grants, triggers, `security definer` RPCs). Audio lives in a private Supabase Storage bucket `recordings`; a recording row is created `pending` by an RPC that enforces the limits, the browser uploads the file straight to Storage (insert policy allows only the path of the caller's own pending row), then a second RPC checks the object exists and marks the row `ready`. Every take is written chunk by chunk to IndexedDB while recording and deleted locally only after `ready`. Deleted rows enqueue their storage path; a server-only cleanup (service role) removes the objects, called after each delete and daily by Vercel Cron.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before writing routes; route handlers + `proxy.ts`), Supabase (Postgres, Storage, Realtime, pg_cron, pgTAP), MediaRecorder + IndexedDB + Wake Lock API, Vitest (+ `fake-indexeddb` dev dependency), Playwright (Chromium fake media devices).

**Spec:** `docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md` (§2 goals + anti-goals, §3 limits, §5 data model + recording, §8 limits, recording safety, permissions, full-song listening). Plan 2: `docs/superpowers/plans/2026-12-13-plan-2-songs-sections.md`.

## Global Constraints

- Repo files in English; user-facing copy only in `src/lib/i18n/tr.ts` (Turkish).
- Limits (spec §3, §8), must match `PLAN_LIMITS` in `src/lib/plans.ts`: free → **500 MB** total recording storage per team; pro → unlimited. Every plan: max **25 MB** and **10 min (600 s)** per recording. Storage counts per team and drops when a recording is deleted. Enforced in DB; UI only displays.
- Decision: recordings of trashed songs still count toward storage until the song is purged (they still occupy space); pending uploads younger than 24 h count too (prevents parallel uploads overshooting).
- Anti-goal (spec §2): no take is ever lost silently. Chunks go to IndexedDB during recording; the local copy is deleted only after the server confirms `ready`. A rejected upload (limit, network, server) keeps the take locally with a reason and "Tekrar dene" / "Sil".
- Over the storage limit: upload rejected, take stays local, message "Depolama dolu. Yer aç ya da Pro'ya geç." (spec §8 "yer aç veya Pro").
- Formats (spec §5, §8): record `audio/webm;codecs=opus` where supported, else `audio/mp4` (iOS Safari). Upload accepts m4a/mp3/wav/webm (MIME allowlist: `audio/webm`, `audio/mp4`, `audio/x-m4a`, `audio/mpeg`, `audio/wav`, `audio/x-wav`, `audio/aac`, `audio/ogg`).
- Recording screen: "Kayıt sürerken ekranı kilitleme." warning + Wake Lock API (spec §8); auto-stop at 600 s.
- Permissions (spec §8): every member adds recordings and comments and changes the selected recording. A member deletes only their own recording/comment; the owner deletes anyone's.
- Full song (spec §8): plays each section's selected recording in section order; a section without one is skipped and the player shows "<Bölüm>: kayıt yok"; the next recording is preloaded; short gaps are fine; no mixing.
- Decision: duration comes from the client (browser metadata), not server-side decoding; the 600 s check uses it.
- Design tokens and a11y from Plan 1 (contrast ≥ 4.5:1, touch targets ≥ 44 px). Record button reachable with one thumb on a 375 px phone.
- Local toolchain: Docker CLI at `%LOCALAPPDATA%/Programs/DockerDesktop/resources/bin` (prepend to PATH before `supabase`). After each migration: `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`.
- New env (server-only, never `NEXT_PUBLIC_`): `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`. Add to `.env.local.example` and `docs/deploy.md`.

## Review Focus

1. The upload fails after a recording (offline, 500, tab reload) → the take stays in IndexedDB, appears under "Gönderilmemiş kayıtlar" with retry; retry succeeds and creates exactly one recording (Task 6 Playwright with `page.route` abort, then reload + retry).
2. The tab crashes or closes mid-recording → the chunks already written survive; on reopen the take is listed as recoverable with its duration estimated from chunk count (Task 3 unit test).
3. A free team at 495 MB uploads a 10 MB file, or two uploads race for the last space → rejected with `storage_limit_reached`, the take is kept locally with the limit message (Task 1 pgTAP counts pending rows; Task 3 unit test keeps the take).
4. A member calls Storage or the API directly to upload into another team's folder, read another team's audio, upload a path without a pending row, or delete someone else's recording → rejected (Task 1 pgTAP on `storage.objects` policies and RPCs).
5. iPhone Safari (no webm) records → `audio/mp4` chosen and the file plays elsewhere; an uploaded wav/m4a plays (Task 2 unit `pickMimeType`; Task 5 Playwright uploads a wav).

---

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261213000006_recordings.sql` | recordings, comments, storage bucket + policies, RPCs, cleanup queue, activity verbs, realtime, cron |
| `supabase/tests/recordings.test.sql` | pgTAP |
| `src/lib/recording/media.ts` | MIME choice, extension, validation, time format (pure) |
| `src/lib/recording/play-queue.ts` | full-song queue from sections (pure) |
| `src/lib/recording/local-takes.ts` | IndexedDB take store |
| `src/lib/recording/upload-take.ts` | upload orchestrator (deps injected) |
| `src/features/recordings/actions.ts` | server actions: begin/finish/select/delete recording, add/delete comment |
| `src/features/recordings/storage-cleanup.ts` | server-only service-role drain of the cleanup queue |
| `src/app/api/cron/storage-cleanup/route.ts`, `vercel.json` | daily cron |
| `src/features/songs/queries.ts` | `getSong` gains recordings (signed URLs) and comments |
| `src/components/recordings/*` | section-recordings, recording-item, recorder, file-upload-button, pending-takes, comments, full-song-player |
| `e2e/recordings.spec.ts`, `e2e/fixtures/tone.wav` (generated in test setup) | Playwright |

---

### Task 1: Recordings schema, storage, limits, comments

**Files:**
- Create: `supabase/migrations/20261213000006_recordings.sql`, `supabase/tests/recordings.test.sql`
- Modify: `src/lib/supabase/database.types.ts` (regenerated)

**Interfaces:**
- Consumes: `is_team_member(uuid)`, `is_team_owner(uuid)`, `team_song_limit` pattern, `activity` table, `purge_trash()`, `section_target(uuid)` (Plan 2).
- Produces:
  - `recordings(id uuid pk, section_id fk cascade, team_id, song_id, author_id, storage_path text unique, mime text, size_bytes bigint, duration_sec numeric(6,1), label text ≤ 60 null, status text in ('pending','ready') default 'pending', is_selected bool default false, created_at, updated_at)`; partial unique index `(section_id) where is_selected`. Path: `{team_id}/{song_id}/{id}.{ext}`, ext from MIME (`webm`, `m4a` for mp4/x-m4a/aac, `mp3`, `wav`, `ogg`).
  - `comments(id uuid pk, section_id fk cascade, team_id, recording_id uuid null fk cascade, at_sec numeric(6,1) null check 0–600, author_id, body text 1–2000 non-blank, created_at)`; check: `at_sec` null when `recording_id` null; trigger: recording belongs to the same section.
  - `storage_cleanup(path text pk, created_at)` — no grants to `anon`/`authenticated`; filled by `after delete` trigger on `recordings`.
  - Bucket `recordings`: private, `file_size_limit` 26214400, MIME allowlist from Global Constraints.
  - Storage policies on `storage.objects` (bucket `recordings`): select → `is_team_member((storage.foldername(name))[1]::uuid)`; insert → `public.can_upload_recording(name)` (security definer: a `pending` row with that `storage_path`, `author_id = auth.uid()`, created < 24 h ago). No update/delete for users.
  - RPCs (authenticated): `begin_recording(p_section uuid, p_size bigint, p_duration numeric, p_mime text, p_label text) returns table(id uuid, storage_path text)`; `finish_recording(p_id uuid) returns void` (caller is author; object exists in `storage.objects`; sets `size_bytes` from object metadata, `status='ready'`; if the actual size breaks a limit → deletes the row and raises the limit error); `select_recording(p_id uuid, p_selected boolean) returns void` (ready rows only; unselects the section's previous one); `team_storage_limit(p_team uuid) returns bigint` (members only; 524288000 free, null pro).
  - Direct grants: recordings → `select`, `delete` (policy: author or owner; select shows `ready` rows plus the caller's own `pending`); comments → `select`, `insert (section_id, recording_id, at_sec, body)`, `delete` (author or owner). `team_id`/`song_id`/`author_id` set by triggers.
  - Errors: `recording_too_large`, `recording_too_long`, `storage_limit_reached`, `unsupported_format`, `song_trashed`, `upload_missing`, `not_author`.
  - Activity verbs added: `recording_added` (on `status` → `ready`), `recording_selected`, `comment_added`; `target` = `section_target(section_id)`.
  - Realtime publication gains `recordings`, `comments`. Cron: daily job deletes `pending` rows older than 24 h (their paths enqueue via the trigger); `purge_trash` cascades and enqueues likewise.

- [ ] **Step 1: Write the failing pgTAP test `supabase/tests/recordings.test.sql`**

Fixture like `songs_rls.test.sql`: owner a1 with free team "Band", member a2, stranger a4 with own team "Other"; one song with two sections. Assertions:
  - a2 `begin_recording(sec, 1000, 12.5, 'audio/webm', null)` → one pending row, path `{team}/{song}/{id}.webm`; a2 sees it, a1 does not until ready.
  - `begin_recording` with size 26214401 → `recording_too_large`; duration 600.1 → `recording_too_long`; mime `'video/mp4'` → `unsupported_format`; section of trashed song → `song_trashed`; a4 on Band's section → `42501`.
  - storage: a2 inserts `storage.objects` row at its pending path → ok; at a random path in Band's folder → `42501`; a4 selects Band's objects → 0 rows; a2 deletes the object → 0 rows affected.
  - `finish_recording` before the object exists → `upload_missing`; after → status `ready`, `size_bytes` = object metadata size; a1 calling it on a2's row → `not_author`.
  - storage limit: seed ready rows totalling 524288000 − 500 bytes; `begin_recording(…, 1000, …)` → `storage_limit_reached`; a pending row of 400 bytes then makes a second 400-byte begin fail; a pending row aged 25 h does not count; `teams.plan='pro'` → passes.
  - `select_recording` twice in one section → exactly one selected; on a pending row → raises; a4 on Band's row → raises.
  - a2 deletes a1's recording → 0 rows; a1 (owner) deletes a2's → row gone and its path in `storage_cleanup`.
  - comment with `at_sec` but no `recording_id` → check violation; with a recording from the other section → raises; a2 deletes a1's comment → 0 rows.
  - `activity` has `recording_added` after finish, `comment_added` after comment insert.
  - a2 `select * from storage_cleanup` → `42501`.

- [ ] **Step 2: Run `npx supabase test db` — expected FAIL (tables missing)**
- [ ] **Step 3: Write the migration** (pattern: Plan 2's `20261213000003_songs.sql` for grants/triggers/RPC style; `security definer set search_path = ''`; revoke execute from `public, anon`; grant RPCs to `authenticated`; storage usage = sum of `size_bytes` of the team's ready rows + pending rows < 24 h old; lock the team row `for update` inside `begin_recording` so concurrent begins serialize)
- [ ] **Step 4: `npx supabase db reset` then `npx supabase test db` — expected all pass (old suites included); regenerate types**
- [ ] **Step 5: Commit** `feat: recordings and comments schema with storage limits`

---

### Task 2: Pure helpers and copy

**Files:**
- Create: `src/lib/recording/media.ts`, `src/lib/recording/play-queue.ts`, `tests/unit/media.test.ts`, `tests/unit/play-queue.test.ts`
- Modify: `src/lib/i18n/tr.ts`, `src/lib/activity-format.ts`, `tests/unit/activity-format.test.ts`, `src/lib/plans.ts` (doc comment only if needed)

**Interfaces:**
- Produces:
  - `pickMimeType(isSupported: (t: string) => boolean): string | null` — order `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/aac`; null if none.
  - `baseMime(t: string): string` — strips `;codecs=…`, lower-case.
  - `ACCEPTED_MIME: readonly string[]` and `ACCEPT_ATTR = '.m4a,.mp3,.wav,.webm,audio/*'`.
  - `validateRecording(r: { sizeBytes: number; durationSec: number; mime: string }, limits: PlanLimits): null | 'too_large' | 'too_long' | 'unsupported_format' | 'empty'`.
  - `formatTime(sec: number): string` — `m:ss`, floors (`0 → "0:00"`, `12.9 → "0:12"`, `600 → "10:00"`).
  - `type QueueItem = { sectionId: string; name: string } & ({ url: string; recordingId: string } | { url: null })`; `buildPlayQueue(sections: { id: string; name: string; recordings: { id: string; url: string; is_selected: boolean }[] }[]): QueueItem[]` — keeps order, one item per section.
  - `nextPlayable(queue: QueueItem[], from: number): number | -1` — next index ≥ `from` with a url.
  - `tr.recordings` (record, stop, upload, selected "Seçilen", select, unselect, delete, confirmDelete, keepScreenOn "Kayıt sürerken ekranı kilitleme.", pendingTitle "Gönderilmemiş kayıtlar", retry "Tekrar dene", discard "Sil", confirmDiscard, uploading, errors per code incl. `storage_limit_reached: 'Depolama dolu. Yer aç ya da Pro'ya geç.'`, micDenied, unsupportedBrowser, noRecordings), `tr.comments` (placeholder, add, atTime "{time} anına bağla", delete), `tr.player` (playAll "Tam şarkıyı dinle", missing "{name}: kayıt yok", stop), activity sentences for the three new verbs.

- [ ] **Step 1: Write failing tests** — `pickMimeType` returns `audio/mp4` when only mp4 is supported (iOS case) and webm-opus when all are; `validateRecording` boundaries 26214400 ok / 26214401 `too_large`, 600 ok / 600.1 `too_long`, `video/mp4` `unsupported_format`, size 0 `empty`; `formatTime` cases above; `buildPlayQueue` with three sections (selected, none selected but has recordings, no recordings) → items 2 and 3 have `url: null`; `nextPlayable` skips nulls and returns -1 at end; `formatActivity` for the three verbs.
- [ ] **Step 2: `npx vitest run tests/unit/media.test.ts tests/unit/play-queue.test.ts tests/unit/activity-format.test.ts` — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Same command — PASS**
- [ ] **Step 5: Commit** `feat: recording media helpers, play queue and copy`

---

### Task 3: Local take store and upload orchestrator

**Files:**
- Create: `src/lib/recording/local-takes.ts`, `src/lib/recording/upload-take.ts`, `tests/unit/local-takes.test.ts`, `tests/unit/upload-take.test.ts`
- Modify: `package.json` (dev: `fake-indexeddb`)

**Interfaces:**
- Produces (`local-takes.ts`, DB `band-takes` v1, stores `takes` key `id` index `songId`, `chunks` autoincrement index `takeId`):
  - `type LocalTake = { id: string; teamId: string; songId: string; sectionId: string; sectionName: string; mime: string; label: string | null; durationSec: number | null; createdAt: number; state: 'recording' | 'ready' | 'failed'; error?: string; server?: { id: string; path: string } }`
  - `createTake(meta: Omit<LocalTake, 'id' | 'createdAt' | 'state' | 'durationSec'>): Promise<string>`; `appendChunk(id: string, chunk: Blob): Promise<void>`; `finishTake(id: string, durationSec: number): Promise<void>`; `saveFileTake(meta, file: Blob, durationSec: number): Promise<string>` (upload path: file stored as one chunk, state `ready`); `updateTake(id, patch: Partial<LocalTake>)`; `getTakeBlob(id): Promise<Blob>`; `listTakes(songId: string): Promise<LocalTake[]>` (a take left in `recording` with no live recorder is returned with `durationSec` = chunk count × 1 s, state `ready`); `removeTake(id): Promise<void>`.
- Produces (`upload-take.ts`):
  - `type UploadDeps = { begin(t: LocalTake, sizeBytes: number): Promise<{ id: string; path: string } | { error: string }>; put(path: string, blob: Blob, mime: string): Promise<{ error?: 'exists' | string }>; finish(id: string): Promise<{ error?: string }> }`
  - `uploadTake(id: string, deps: UploadDeps): Promise<{ ok: true } | { ok: false; error: string }>` — reuses `take.server` if set (skips `begin`); `put` returning `exists` counts as success; `removeTake` only after `finish` succeeds; any failure → `updateTake(id, { state: 'failed', error })` and the take stays.

- [ ] **Step 1: Write failing tests** (`import 'fake-indexeddb/auto'`): chunks appended in order come back as one Blob of summed size; a take left in `recording` with 5 chunks is listed with `durationSec` 5; `listTakes` filters by song; `uploadTake` happy path removes the take and calls begin/put/finish once each; `begin` → `{ error: 'storage_limit_reached' }` keeps the take with that error; `put` throws (network) → take kept with `server` stored, a second `uploadTake` does not call `begin` again; `put` → `exists` then finish ok → removed; `finish` error → take kept.
- [ ] **Step 2: `npx vitest run tests/unit/local-takes.test.ts tests/unit/upload-take.test.ts` — FAIL**
- [ ] **Step 3: Implement** (plain IndexedDB wrapped in promises; no extra runtime dependency)
- [ ] **Step 4: Same command — PASS**
- [ ] **Step 5: Commit** `feat: local take store and resilient upload`

---

### Task 4: Server actions, song query, storage cleanup

**Files:**
- Create: `src/features/recordings/actions.ts`, `src/features/recordings/storage-cleanup.ts`, `src/app/api/cron/storage-cleanup/route.ts`, `vercel.json`
- Modify: `src/features/songs/queries.ts`, `src/proxy.ts` (let `/api/cron/` through without a session), `.env.local.example`, `docs/deploy.md`

**Interfaces:**
- Consumes: Task 1 RPCs/tables; `createServerClient` from `src/lib/supabase/server.ts`.
- Produces:
  - `beginRecording(input: { sectionId: string; sizeBytes: number; durationSec: number; mime: string; label: string | null }): Promise<{ id: string; path: string } | { error: string }>` — error is the DB code from Task 1 or `'generic'`.
  - `finishRecording(id: string): Promise<{ error?: string }>`; `selectRecording(id: string, selected: boolean): Promise<{ error?: string }>`; `deleteRecording(id: string): Promise<{ error?: string }>` (deletes the row with the user's client, then `await drainStorageCleanup()` best-effort; a cleanup failure is logged, not returned); `addComment(input: { sectionId: string; body: string; recordingId?: string; atSec?: number }): Promise<{ error?: 'invalid' | 'generic' }>`; `deleteComment(id: string): Promise<{ error?: string }>`. All call `revalidatePath` like Plan 2 actions.
  - `drainStorageCleanup(limit = 100): Promise<number>` — `import 'server-only'`; service-role client (`SUPABASE_SERVICE_ROLE_KEY`); reads up to `limit` paths, `storage.from('recordings').remove(paths)`, deletes those queue rows; returns count.
  - `GET /api/cron/storage-cleanup` — 401 unless `Authorization: Bearer ${CRON_SECRET}`; else `{ removed: number }`. `vercel.json`: `{ "crons": [{ "path": "/api/cron/storage-cleanup", "schedule": "30 3 * * *" }] }`.
  - `SongDetail` gains `limits: PlanLimits` (`PLAN_LIMITS[team.plan]`), passed down to upload/recorder components.
  - `SectionDetail` gains `recordings: RecordingView[]` and `comments: CommentView[]`: `RecordingView = { id; author_id; label: string | null; duration_sec: number; mime; is_selected: boolean; created_at; url: string }` (ready only, selected first then oldest first; `url` from one `createSignedUrls(paths, 3600)` call), `CommentView = { id; author_id; body; recording_id: string | null; at_sec: number | null; created_at }` (oldest first).

- [ ] **Step 1: Write the failing Playwright smoke test in `e2e/recordings.spec.ts`**: `GET /api/cron/storage-cleanup` without the header → 401; with `Bearer ${process.env.CRON_SECRET}` → 200 and JSON `removed` is a number.
- [ ] **Step 2: `npx playwright test e2e/recordings.spec.ts` — FAIL (404 / redirect to /login)**
- [ ] **Step 3: Implement actions, cleanup, route, proxy exception, query changes; document the two env vars and the Vercel cron in `docs/deploy.md`**
- [ ] **Step 4: Same command — PASS; `npm run lint` and `npx tsc --noEmit` clean**
- [ ] **Step 5: Commit** `feat: recording actions, signed playback urls, storage cleanup cron`

---

### Task 5: Section recordings list, playback, select, delete, file upload, pending takes

**Files:**
- Create: `src/components/recordings/section-recordings.tsx`, `recording-item.tsx`, `file-upload-button.tsx`, `pending-takes.tsx`, `src/lib/recording/client-upload.ts`
- Modify: `src/components/songs/section-row.tsx` (recordings slot spanning the full row width), `src/components/songs/section-table.tsx`, `src/app/t/[teamId]/s/[songId]/page.tsx` (render `<PendingTakes>` above the sections), `e2e/recordings.spec.ts`

**Interfaces:**
- Consumes: Task 2 helpers, Task 3 store/orchestrator, Task 4 actions and `RecordingView`.
- Produces:
  - `browserUploadDeps(): UploadDeps` in `client-upload.ts` — `begin` → `beginRecording`, `put` → browser Supabase client `storage.from('recordings').upload(path, blob, { contentType: mime, upsert: false })` (duplicate error → `'exists'`), `finish` → `finishRecording`.
  - `<SectionRecordings section names currentUserId isOwner songId teamId limits />`: selected recording first with "Seçilen" badge; each `<RecordingItem>` shows label or "Kayıt {n}", author name, `formatTime(duration)`, a native `<audio controls preload="metadata">`, select/unselect toggle, delete for author/owner (confirm); `<FileUploadButton>` and the recorder slot (Task 6); empty state `tr.recordings.noRecordings`.
  - `<FileUploadButton section teamId songId />`: `<input type=file accept={ACCEPT_ATTR}>`; reads duration via a hidden `Audio` element's `loadedmetadata`; `validateRecording` with `limits` (prop from `SongDetail.limits`); `saveFileTake` then `uploadTake`; errors shown with `tr.recordings.errors[code]`.
  - `<PendingTakes songId />` (client): `listTakes(songId)` on mount and after every upload attempt; each row: section name, duration, error message, "Tekrar dene" (`uploadTake`), "Sil" (confirm, `removeTake`); hidden when empty.
  - `useOnline` retry: when the `online` event fires, retry all `failed` takes of the song once.

- [ ] **Step 1: Write failing Playwright tests** (test setup writes a 2 s 440 Hz mono 8 kHz PCM `tone.wav` into `e2e/fixtures/` if missing): member uploads `tone.wav` into Verse → one recording item with duration `0:02` and an audio element whose `src` responds 200; second upload then "Seç" on it → only it carries "Seçilen"; member B cannot see a delete button on A's recording, owner can and deleting removes it; uploading a `.txt` renamed `.wav` with MIME `text/plain` → error text, nothing listed.
- [ ] **Step 2: `npx playwright test e2e/recordings.spec.ts` — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Same command — PASS**
- [ ] **Step 5: Commit** `feat: section recordings with upload, playback and selection`

---

### Task 6: Browser recorder

**Files:**
- Create: `src/components/recordings/recorder.tsx`
- Modify: `src/components/recordings/section-recordings.tsx`, `playwright.config.ts` (Chromium `launchOptions.args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']`, `permissions: ['microphone']`), `e2e/recordings.spec.ts`

**Interfaces:**
- Consumes: `pickMimeType`, `createTake`/`appendChunk`/`finishTake`, `uploadTake`, `browserUploadDeps`.
- Produces: `<Recorder section teamId songId onDone />` — states idle → recording → uploading → idle; "Kaydet" button ≥ 56 px; while recording: running `formatTime` timer, "Durdur", the `keepScreenOn` warning, `navigator.wakeLock.request('screen')` (released on stop; ignored when unsupported); `MediaRecorder(stream, { mimeType })` with `start(1000)`, each `dataavailable` → `appendChunk` before anything else; auto-stop at `maxRecordingSec`; on stop → `finishTake` → `uploadTake`; mic permission denied → `tr.recordings.micDenied`; no `MediaRecorder` or no supported MIME → `tr.recordings.unsupportedBrowser`. Stops tracks on unmount.

- [ ] **Step 1: Write failing Playwright tests**: record ~3 s in Verse then stop → one recording with duration between `0:02` and `0:04` and no pending takes; with `page.route('**/storage/v1/object/recordings/**', r => r.abort())` record and stop → "Gönderilmemiş kayıtlar" lists one take with an error, no recording item; reload the page → the take is still listed; `page.unroute`, click "Tekrar dene" → one recording item, pending list gone (exactly one recording, Review Focus 1).
- [ ] **Step 2: `npx playwright test e2e/recordings.spec.ts` — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Same command — PASS**
- [ ] **Step 5: Commit** `feat: in-browser recorder with local safety copy`

---

### Task 7: Comments with timestamps

**Files:**
- Create: `src/components/recordings/comments.tsx`
- Modify: `src/components/recordings/section-recordings.tsx`, `recording-item.tsx`, `e2e/recordings.spec.ts`

**Interfaces:**
- Consumes: `addComment`, `deleteComment`, `CommentView`, `formatTime`.
- Produces: `<Comments section names currentUserId isOwner activeRecording />` where `activeRecording: { id: string; label: string; currentTime: number } | null` is the last recording played or paused in this section (lifted state in `SectionRecordings`, updated from `timeupdate`/`pause`). Form: textarea (1–2000 chars), checkbox "{time} anına bağla" shown only when `activeRecording` is set (default checked), submit. List: author, body, a time chip "Kayıt 2 · 0:12" that seeks the matching `<audio>` to `at_sec` and plays it; delete for author/owner. `RecordingItem` exposes `seek(sec)` through a ref map keyed by recording id.

- [ ] **Step 1: Write failing Playwright tests**: after uploading `tone.wav`, play then pause near 1 s, add comment "girişi kısalt" with the time box checked → listed with chip `0:01`; clicking the chip sets the audio `currentTime` to ≈ 1 (evaluate on the element, tolerance 0.3); a plain comment without a recording shows no chip; member B cannot delete A's comment, owner can.
- [ ] **Step 2: Run — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run — PASS**
- [ ] **Step 5: Commit** `feat: section comments linked to recording moments`

---

### Task 8: Full-song player

**Files:**
- Create: `src/components/recordings/full-song-player.tsx`
- Modify: `src/components/songs/song-header.tsx` (or the song page) to render it, `e2e/recordings.spec.ts`

**Interfaces:**
- Consumes: `buildPlayQueue`, `nextPlayable`, `SectionDetail.recordings`.
- Produces: `<FullSongPlayer sections={SectionDetail[]} kindNames />` — "Tam şarkıyı dinle" button (disabled when no section has a selected recording); while playing: current section name, every skipped section announced in an `aria-live="polite"` line `"{name}: kayıt yok"`, "Durdur"; two `HTMLAudioElement`s: current plays, next is `preload="auto"` with the next playable url; on `ended` swap and advance; at the end returns to idle. Section names: label or kind name, as in `SectionRow`.

- [ ] **Step 1: Write failing Playwright test**: song with Verse (selected `tone.wav`), Bridge (no recording), Chorus (selected `tone.wav`) → click "Tam şarkıyı dinle" → "Verse" shown as playing; "Bridge: kayıt yok" appears; within 8 s "Chorus" is playing; afterwards the button is back.
- [ ] **Step 2: Run — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run — PASS**
- [ ] **Step 5: Commit** `feat: full song playback of selected recordings`

---

### Task 9: Live updates and activity for recordings

**Files:**
- Modify: `src/features/realtime/realtime-refresher.tsx` (`TABLES` += `recordings`, `comments`), `e2e/live.spec.ts`

**Interfaces:**
- Consumes: Task 1 publication and verbs, Task 2 activity sentences.

- [ ] **Step 1: Write failing Playwright test in `e2e/live.spec.ts`** (two contexts via `setupTeamWithMember`): A uploads `tone.wav` to Verse → B's open page shows the recording within 5 s without reload, and B's activity feed shows A's "kayıt ekledi" line; B adds a comment → appears on A's page within 5 s.
- [ ] **Step 2: Run — FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Full suite — `npx supabase test db`, `npm test`, `npx playwright test`, `npm run lint`, `npm run build` all pass**
- [ ] **Step 5: Commit** `feat: live updates for recordings and comments`
