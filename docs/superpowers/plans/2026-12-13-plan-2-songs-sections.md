# Plan 2 – Songs, Sections, Lyrics, Chords, Live Updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Team members create songs (title, key, BPM, status), build ordered sections with chords and multiple lyric ideas (one selected), see each other's changes within seconds, never silently overwrite each other, and follow a recent-activity feed; free teams are capped at 3 songs, and deleted songs sit in a 30-day trash.

**Architecture:** All rules live in Postgres (RLS, column grants, triggers, `security definer` RPCs), same as Plan 1. Next.js server components read; server actions write. Autosave fields use compare-and-set on the field's previous value, so a concurrent change becomes a visible conflict instead of an overwrite. Live updates: one Supabase Realtime channel per team; any change triggers a debounced `router.refresh()`, and dirty fields keep their local draft.

**Tech Stack:** Next.js 16 (App Router; read `node_modules/next/dist/docs/` before writing routes — `proxy.ts`, `LayoutProps`/`PageProps` globals), Supabase (Postgres, RLS, Realtime, pg_cron, pgTAP), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md` (§2 goals, §5 data model + live updates, §6 screens 2 and 5, §8 limits/permissions/concurrent editing). Plan 1: `docs/superpowers/plans/2026-12-13-plan-1-temel-altyapi.md`.

## Global Constraints

- Repo files in English; user-facing copy only in `src/lib/i18n/tr.ts` (Turkish).
- Song limit: free → 3 non-deleted songs per team (any status); pro → unlimited. Trashed songs do not count. Enforced in DB; UI only displays. Must match `PLAN_LIMITS` in `src/lib/plans.ts`.
- Trash: soft delete, restorable for 30 days, then purged.
- Permissions (spec §8): every member adds songs, sections, lyric ideas, edits chords/song fields, and changes "selected". A member deletes only their own lyric idea; the owner deletes anyone's. Trashing/restoring a song is owner-only. Sections: deletable by their creator or the owner (decision; spec silent).
- Song status values: `idea` / `demo` / `ready` (UI: Fikir / Demo / Hazır).
- Concurrent editing (spec §8): text fields save ~1 s after typing stops; a save never overwrites a value someone else changed meanwhile — the user sees "<name> bunu değiştirdi" with "Yenisini gör" / "Benimkini kaydet". Decision: the check compares the field's previous value (field-level, so edits to other fields of the same row do not cause false conflicts); `updated_at`/`updated_by` are still maintained and `updated_by` supplies the name.
- Live updates (spec §2): another member's change appears on an open page within a few seconds.
- Design tokens and a11y rules from Plan 1 (contrast ≥ 4.5:1, touch targets ≥ 44 px, chords in JetBrains Mono).
- Local toolchain: Docker CLI is at `%LOCALAPPDATA%/Programs/DockerDesktop/resources/bin` (prepend to PATH before `supabase` commands). After each migration regenerate types: `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`.

## Review Focus

1. Two members edit the same chords field at once → the later save must not overwrite; it shows the conflict notice and both choices work (Task 5 Playwright, two browser contexts).
2. User types and immediately clicks to another song (debounce not yet fired) → the text is saved, not lost (Task 5 Playwright: blur flushes the save).
3. Free team with 3 live songs restores a trashed song, or creates a 4th → rejected with the limit dialog; trashed songs do not count (Task 1 pgTAP + Task 4/7 Playwright).
4. A non-owner member calls the API directly to trash a song or delete someone else's lyric idea, or writes `team_id`/`deleted_at`/`is_selected` columns → rejected (Task 1 pgTAP).
5. A user opens a song URL from another team or a trashed song's URL → 404 (other team) / trash notice with owner restore link (trashed) (Task 5 Playwright).

---

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261213000003_songs.sql` | songs, sections, lyric_ideas; RLS, grants, triggers, song limit, trash RPCs, section move, lyric select |
| `supabase/migrations/20261213000004_activity_realtime.sql` | activity table + triggers, realtime publication, trash purge cron |
| `supabase/tests/songs_rls.test.sql`, `supabase/tests/activity.test.sql` | pgTAP |
| `src/lib/field-rules.ts` | allowlist + validation of editable fields (pure) |
| `src/lib/autosave.ts` | autosave state reducer (pure) |
| `src/lib/activity-format.ts` | activity row → Turkish sentence + relative time (pure) |
| `src/features/songs/queries.ts` | server reads: song list, song detail, trash |
| `src/features/songs/actions.ts` | server actions: create/trash/restore song, saveField, sections, lyric ideas |
| `src/features/realtime/realtime-refresher.tsx` | client: team channel → debounced `router.refresh()` |
| `src/components/songs/*` | song-tabs, limit-dialog, song-header, section-table, section-row, lyric-ideas, autosave-field, conflict-notice, trash-list |
| `src/components/activity-feed.tsx` | sidebar recent activity |
| `src/app/t/[teamId]/page.tsx`, `s/[songId]/page.tsx`, `trash/page.tsx` | routes |
| `e2e/songs.spec.ts`, `e2e/live.spec.ts`, `e2e/helpers.ts` | Playwright |

---

### Task 1: Songs schema, permissions, limit, trash

**Files:**
- Create: `supabase/migrations/20261213000003_songs.sql`, `supabase/tests/songs_rls.test.sql`
- Modify: `src/lib/supabase/database.types.ts` (regenerated)

**Interfaces:**
- Consumes: `public.is_team_member(uuid)`, `public.is_team_owner(uuid)` (Plan 1).
- Produces:
  - `songs(id uuid pk, team_id uuid, title text 1–80, key text ≤ 12 null, bpm int 20–300 null, status text in ('idea','demo','ready') default 'idea', created_by, updated_by, created_at, updated_at, deleted_at timestamptz null, deleted_by uuid null)`
  - `sections(id, song_id fk cascade, team_id, kind text in ('intro','verse','pre_chorus','chorus','bridge','outro','custom'), label text ≤ 40 null, position int, chords text not null default '' ≤ 500, bars_per_chord smallint 1–8 default 1, created_by, updated_by, created_at, updated_at)`
  - `lyric_ideas(id, section_id fk cascade, team_id, author_id, body text 1–4000 non-blank, is_selected bool default false, updated_by, created_at, updated_at)`; partial unique index `(section_id) where is_selected`.
  - RPCs (authenticated only): `trash_song(p_song uuid) returns void`, `restore_song(p_song uuid) returns void`, `move_section(p_section uuid, p_dir int) returns void` (−1 up / +1 down, swaps with neighbour, no-op at edge), `select_lyric(p_lyric uuid, p_selected boolean) returns void`, `team_song_limit(p_team uuid) returns int` (3 for free, null for pro).
  - Error codes raised: `song_limit_reached`, `song_trashed`, `not_owner`, `trash_expired`.

- [ ] **Step 1: Write the failing pgTAP test `supabase/tests/songs_rls.test.sql`**

Fixture like `teams_rls.test.sql`: owner a1 with team "Band" (free), member a2, stranger a4. Assertions:
  - member inserts song (only `team_id, title` granted) → lives; `created_by` = member.
  - stranger cannot see or insert songs of the team (0 rows / `42501`).
  - 4th live song in free team → throws `song_limit_reached`; after owner `trash_song` on one, a new song lives; `restore_song` of the trashed one while 3 live → throws `song_limit_reached`.
  - setting `teams.plan='pro'` (as postgres) → 4th song lives (`team_song_limit` null).
  - member `trash_song` → throws `not_owner`; member `update songs set deleted_at = now()` → `42501`.
  - `restore_song` on a song trashed 31 days ago → throws `trash_expired`.
  - section insert sets `team_id` from the song and `position` = max+1; insert into a trashed song's section → throws `song_trashed`.
  - `move_section(second, -1)` swaps positions 1↔2; at top it is a no-op.
  - member updates `sections.chords` → lives and `updated_by` = member; writing `sections.team_id` → `42501`.
  - section delete by another non-owner member → 0 rows deleted; by creator or owner → deleted.
  - lyric insert sets `author_id` = caller; another member updating its `body` → 0 rows; author → 1 row; client writing `is_selected` → `42501`.
  - `select_lyric(x, true)` then `select_lyric(y, true)` in same section → only y selected; `select_lyric(y, false)` → none selected.
  - member deletes another's lyric → 0 rows; owner deletes it → deleted.

- [ ] **Step 2: Run** `npm run test:db` — Expected: FAIL (relations do not exist).

- [ ] **Step 3: Write the migration**

Approach: `set_row_defaults()` BEFORE INSERT trigger fills `created_by/author_id = auth.uid()`, and for sections/lyric_ideas copies `team_id` from the parent and raises `song_trashed` if the parent song has `deleted_at`; sections get `position = coalesce(max,0)+1`. `touch_row()` BEFORE UPDATE sets `updated_at = now()`, `updated_by = auth.uid()` and raises `song_trashed` for children of trashed songs. `check_song_limit()` BEFORE INSERT on songs and BEFORE UPDATE OF deleted_at (when it goes not-null → null) counts live songs with `for update` on the team row (serialises concurrent inserts) and raises `song_limit_reached`. Column grants like Plan 1: songs insert `(team_id, title)`, update `(title, key, bpm, status)`; sections insert `(song_id, kind, label, chords)`, update `(kind, label, chords, bars_per_chord)`; lyric_ideas insert `(section_id, body)`, update `(body)`. Delete granted on sections and lyric_ideas only, gated by policies; songs never deleted by clients. All RPCs `security definer set search_path = ''`, revoked from `public, anon`.

- [ ] **Step 4: Run** `npm run test:db` — Expected: all pass. Regenerate types; `npx tsc --noEmit` passes.

- [ ] **Step 5: Commit** `feat: songs, sections, lyric ideas schema with limits and trash`

---

### Task 2: Activity feed data, realtime publication, trash purge

**Files:**
- Create: `supabase/migrations/20261213000004_activity_realtime.sql`, `supabase/tests/activity.test.sql`
- Modify: `src/lib/supabase/database.types.ts`, `docs/deploy.md` (cloud: enable pg_cron extension before `db push`)

**Interfaces:**
- Consumes: Task 1 tables.
- Produces: `activity(id bigint identity pk, team_id, actor_id uuid null, verb text, song_id uuid null fk on delete set null, target jsonb, created_at)`. Verbs and `target` keys:
  - `song_created`, `song_trashed`, `song_restored` → `{ "song_title" }`
  - `section_added`, `chords_updated` → `{ "song_title", "section_id", "kind", "label" }`
  - `lyric_added`, `lyric_selected` → same as section, plus nothing else
  - Realtime publication `supabase_realtime` includes `songs, sections, lyric_ideas, activity`.

- [ ] **Step 1: Write failing pgTAP `supabase/tests/activity.test.sql`**: creating a song / section / lyric, selecting a lyric, trashing and restoring each add exactly one row with the verb and target above and `actor_id` = caller; two chords updates by the same user on the same section within 10 minutes → one `chords_updated` row; by a different user → two rows; clients cannot insert/update/delete activity (`42501`); stranger sees 0 activity rows; `purge_trash()` deletes songs trashed > 30 days ago and keeps one trashed 29 days ago; `cron.job` has a job named `purge-trash`.

- [ ] **Step 2: Run** `npm run test:db` — Expected: FAIL.

- [ ] **Step 3: Write the migration**: AFTER triggers (`security definer`) write activity; select policy `is_team_member(team_id)`; revoke all writes. `purge_trash()` security definer, executable by nobody but postgres; `create extension if not exists pg_cron` and `cron.schedule('purge-trash', '17 3 * * *', 'select public.purge_trash()')`. `alter publication supabase_realtime add table ...`.

- [ ] **Step 4: Run** `npm run test:db` — PASS; regenerate types.

- [ ] **Step 5: Commit** `feat: activity log, realtime publication, trash purge`

---

### Task 3: Pure helpers and copy

**Files:**
- Create: `src/lib/field-rules.ts`, `src/lib/autosave.ts`, `src/lib/activity-format.ts`, `tests/unit/field-rules.test.ts`, `tests/unit/autosave.test.ts`, `tests/unit/activity-format.test.ts`
- Modify: `src/lib/i18n/tr.ts`

**Interfaces:**
- Produces:
  - `type EditableTable = 'songs' | 'sections' | 'lyric_ideas'`
  - `validateField(table: EditableTable, field: string, raw: string): { ok: true; value: string | number | null } | { ok: false; error: string }` — allowlist: songs `title,key,bpm,status`; sections `kind,label,chords,bars_per_chord`; lyric_ideas `body`. Limits from Task 1. Trims title/label/key; empty key/label/bpm → `null`; chords kept verbatim (free text).
  - `type AutosaveState = { base: string; draft: string; phase: 'idle' | 'dirty' | 'saving' | 'conflict' | 'error'; theirs?: string; by?: string | null }`
  - `autosaveReducer(s, a)`, actions: `{type:'edit', value}`, `{type:'saveStart'}`, `{type:'saved', value}`, `{type:'conflict', current, by}`, `{type:'error'}`, `{type:'external', value}`, `{type:'takeTheirs'}`, `{type:'keepMine'}`.
  - `formatActivity(row: { verb: string; target: Record<string, unknown> }, actorName: string): string`
  - `relativeTime(iso: string, now: Date): string` (Intl.RelativeTimeFormat 'tr', numeric 'auto').
  - `tr.songs`, `tr.sections`, `tr.lyrics`, `tr.conflict`, `tr.limit`, `tr.trash`, `tr.activity` blocks (keys below are what later tasks and e2e use).

- [ ] **Step 1: Write failing tests** — key assertions:
  - `validateField('songs','bpm','120')` → `{ok:true,value:120}`; `'19'`, `'abc'` → `ok:false`; `''` → `value:null`.
  - `validateField('songs','status','ready')` ok; `'done'` → `ok:false`; `validateField('songs','deleted_at','x')` → `ok:false`.
  - `validateField('sections','chords','Am7/G  Bbmaj7 F#m')` → value unchanged; 501 chars → `ok:false`.
  - `validateField('lyric_ideas','body','   ')` → `ok:false`.
  - reducer: `external` while `idle` → base and draft become the value; `external` while `dirty` → draft unchanged; `conflict` → phase `conflict` with `theirs`/`by`; `takeTheirs` → base=draft=theirs, `idle`; `keepMine` → base=theirs, draft kept, phase `dirty` (next save compares against theirs); `saved` while user kept typing (draft ≠ saved value) → base=saved, phase `dirty`.
  - `formatActivity({verb:'lyric_added',target:{song_title:'Gece Treni',kind:'verse',label:'Verse 2'}},'Deniz')` → `'Deniz, Gece Treni · Verse 2 bölümüne söz ekledi'`; label null → kind name (`chorus` → `Nakarat`).
  - `relativeTime` of 2 min ago → `'2 dakika önce'`.

- [ ] **Step 2: Run** `npm test` — FAIL.

- [ ] **Step 3: Implement.** Copy (exact, used by e2e): `tr.songs.newSong 'Yeni şarkı'`, `titleLabel 'Şarkı adı'`, `keyLabel 'Ton'`, `bpmLabel 'BPM'`, `statusLabel 'Durum'`, `status {idea:'Fikir',demo:'Demo',ready:'Hazır'}`, `empty 'Henüz şarkı yok. İlk şarkını ekle.'`, `trashSong 'Çöpe taşı'`, `trashedNotice 'Bu şarkı çöpte.'`; `tr.sections.add 'Bölüm ekle'`, `kinds {intro:'Giriş',verse:'Verse',pre_chorus:'Pre-Chorus',chorus:'Nakarat',bridge:'Bridge',outro:'Çıkış',custom:'Özel'}`, `chordsLabel 'Akorlar'`, `moveUp 'Yukarı taşı'`, `moveDown 'Aşağı taşı'`, `delete 'Bölümü sil'`, `confirmDelete 'Bölüm ve içindeki sözler silinecek. Emin misin?'`; `tr.lyrics.add 'Söz fikri ekle'`, `select 'Seçilen yap'`, `selected 'Seçilen'`, `delete 'Sil'`; `tr.conflict.changedBy '{name} bunu değiştirdi'`, `seeTheirs 'Yenisini gör'`, `keepMine 'Benimkini kaydet'`, `saving 'Kaydediliyor…'`, `saved 'Kaydedildi'`, `saveError 'Kaydedilemedi, tekrar deneniyor'`; `tr.limit.title 'Şarkı sınırına ulaştın'`, `body 'Ücretsiz planda en fazla 3 şarkı olabilir. Çöpteki şarkılar sayılmaz; bir şarkıyı silerek yer açabilirsin.'`, `pro 'Pro plan yakında. Şimdilik bize yaz, ekibini Pro yapalım.'`, `contact 'Bize yaz'`; `tr.trash.title 'Çöp kutusu'`, `restore 'Geri al'`, `daysLeft '{n} gün kaldı'`, `empty 'Çöp kutusu boş.'`; `tr.activity.title 'Son hareketler'` plus one template per verb. Remove `tr.team.songsSoon`.

- [ ] **Step 4: Run** `npm test` — PASS.

- [ ] **Step 5: Commit** `feat: field rules, autosave reducer, activity format`

---

### Task 4: Song list, create, limit dialog

**Files:**
- Create: `src/features/songs/queries.ts`, `src/features/songs/actions.ts`, `src/components/songs/song-tabs.tsx`, `src/components/songs/limit-dialog.tsx`, `src/app/t/[teamId]/s/[songId]/page.tsx` (stub showing title; filled in Task 5), `e2e/songs.spec.ts`
- Modify: `src/app/t/[teamId]/page.tsx`, `src/app/t/[teamId]/layout.tsx`, `e2e/helpers.ts`, `.env.local.example` (`NEXT_PUBLIC_CONTACT_EMAIL=`)

**Interfaces:**
- Consumes: `getTeamContext` (Plan 1), `PLAN_LIMITS`, `tr.songs`, `tr.limit`.
- Produces:
  - `listSongs(teamId): Promise<{ id: string; title: string; status: string }[]>` (live only, `created_at` order)
  - `createSong(teamId: string, title: string): Promise<{ id: string } | { error: 'limit' | 'invalid' | 'generic' }>` (maps `song_limit_reached` → `'limit'`)
  - `<SongTabs ctx songs activeId? />` — tabs link to `/t/{teamId}/s/{id}`; "Yeni şarkı" opens a title input; shows `x/3` for free; on `'limit'` opens `<LimitDialog />` (mailto `NEXT_PUBLIC_CONTACT_EMAIL`, hidden when unset).
  - `/t/[teamId]`: redirects to the first live song, else empty state + `SongTabs`.
  - e2e helper `createSong(page, title)`.

- [ ] **Step 1: Write failing Playwright tests in `e2e/songs.spec.ts`**: new user creates team, adds "Gece Treni" → URL `/t/{id}/s/{songId}`, tab visible, counter `1/3`; after adding 3 songs, the 4th attempt shows "Şarkı sınırına ulaştın" and no 4th tab.
- [ ] **Step 2: Run** `npm run test:e2e -- e2e/songs.spec.ts` — FAIL.
- [ ] **Step 3: Implement** queries, `createSong`, components, routes. Song page and layout keep `getTeamContext` access check; layout passes songs to `SongTabs` above `children`.
- [ ] **Step 4: Run** the spec — PASS; `npm run lint` clean.
- [ ] **Step 5: Commit** `feat: song list, create song, song limit dialog`

---

### Task 5: Song page — header, sections, chords, autosave with conflicts

**Files:**
- Create: `src/components/songs/song-header.tsx`, `section-table.tsx`, `section-row.tsx`, `autosave-field.tsx`, `conflict-notice.tsx`
- Modify: `src/features/songs/queries.ts`, `src/features/songs/actions.ts`, `src/app/t/[teamId]/s/[songId]/page.tsx`, `e2e/songs.spec.ts`, `e2e/helpers.ts`

**Interfaces:**
- Consumes: `validateField`, `autosaveReducer`, Task 1 RPCs, `tr.sections`, `tr.conflict`.
- Produces:
  - `getSong(teamId, songId): Promise<SongDetail | null>` where `SongDetail = { song: {id,title,key,bpm,status,deleted_at}; sections: { id; kind; label; position; chords; bars_per_chord; created_by; updated_by; lyrics: LyricIdea[] }[]; names: Record<string,string> }` and `LyricIdea = { id; body; is_selected; author_id; updated_by }`. `null` when not visible (→ `notFound()`).
  - `saveField(input: { table: EditableTable; id: string; field: string; expected: string; next: string }): Promise<{ status: 'saved'; value: string } | { status: 'conflict'; current: string; by: string | null } | { status: 'error' }>` — validates with `validateField`, then `update … set field = next where id = … and field is not distinct from expected` (`.eq` / `.is` for null) `.select()`; 0 rows → re-read current value and `updated_by` display name → `conflict` (or `error` if the row is gone / not allowed).
  - `addSection(songId, kind)`, `moveSection(sectionId, dir: -1 | 1)`, `deleteSection(sectionId)`, `trashSong(songId)` (owner UI only) — each `Promise<{ error?: string }>` and `revalidatePath` the song page.
  - `<AutosaveField table id field value multiline? label />` — debounce 1000 ms, saves immediately on blur, `beforeunload` warning while `dirty|saving`, adopts new `value` props via `external`, renders `ConflictNotice` in `conflict` phase. Status `<select>` saves on change through the same action.
  - e2e helper `setupTeamWithMember(browser): Promise<{ owner: Page; member: Page; teamUrl: string }>` (invite flow from `e2e/invite.spec.ts`).

- [ ] **Step 1: Write failing tests** in `e2e/songs.spec.ts`:
  - edit title, key "Am", BPM 92, status Demo; reload → values kept.
  - add Verse and Nakarat; type `Am F C G` in Verse chords; reload → kept; "Aşağı taşı" on Verse → order Nakarat, Verse after reload.
  - **flush on navigate:** type chords and within 200 ms click another song tab; come back → chords saved.
  - **conflict:** with `setupTeamWithMember`, both open the song; member focuses Verse chords and types `Dm`; owner sets Verse chords to `Em` and blurs; member blurs → sees "… bunu değiştirdi"; "Yenisini gör" shows `Em`; repeat and "Benimkini kaydet" → owner's page shows the member's value after reload.
  - bad BPM `500` → inline error, value not saved.
  - other team's song URL → 404; owner trashes song → its URL shows "Bu şarkı çöpte." and it leaves the tabs.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Layout per reference: header (title, key, BPM, status chip), section table rows `kind/label · chords (mono) · lyrics` (lyrics cell filled in Task 6); stacks into cards below `md`. Sections delete button shown to creator/owner, with confirm.
- [ ] **Step 4: Run** the spec — PASS; `npm test`, `npm run lint` clean.
- [ ] **Step 5: Commit** `feat: song page with sections, chords and conflict-safe autosave`

---

### Task 6: Lyric ideas

**Files:**
- Create: `src/components/songs/lyric-ideas.tsx`
- Modify: `src/features/songs/actions.ts`, `src/components/songs/section-row.tsx`, `e2e/songs.spec.ts`

**Interfaces:**
- Consumes: `SongDetail.sections[].lyrics`, `saveField` (`lyric_ideas.body`), `select_lyric`.
- Produces: `addLyric(sectionId: string, body: string)`, `selectLyric(lyricId: string, selected: boolean)`, `deleteLyric(lyricId: string)` → `Promise<{ error?: string }>`. `<LyricIdeas section names currentUserId isOwner />`: selected idea first and marked "Seçilen"; others collapsed under a count; author name on each; body editable (AutosaveField) only by author; delete shown to author/owner.

- [ ] **Step 1: Write failing tests**: add two ideas to Verse, select the second → it is marked "Seçilen" and listed first after reload; select the first → only the first is selected; member cannot see delete/edit on owner's idea but can select it; owner deletes member's idea.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: lyric ideas with selection`

---

### Task 7: Trash page

**Files:**
- Create: `src/app/t/[teamId]/trash/page.tsx`, `src/components/songs/trash-list.tsx`
- Modify: `src/features/songs/queries.ts`, `src/features/songs/actions.ts`, `src/components/app-sidebar.tsx` (owner-only "Çöp kutusu" link), `e2e/songs.spec.ts`

**Interfaces:**
- Produces: `listTrash(teamId): Promise<{ id; title; deleted_at }[]>` (trashed within 30 days, newest first); `restoreSong(songId): Promise<{ error?: 'limit' | 'expired' | 'generic' }>`. Non-owner visiting `/trash` → 404. Days left = `30 - floor((now - deleted_at)/1 day)`.

- [ ] **Step 1: Write failing tests**: owner trashes a song → appears in trash with "30 gün kaldı"; "Geri al" → back in tabs; with 3 live songs, restoring shows the limit dialog; member gets 404 on `/trash` and sees no trash link.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: song trash with restore`

---

### Task 8: Live updates and activity feed

**Files:**
- Create: `src/features/realtime/realtime-refresher.tsx`, `src/components/activity-feed.tsx`, `e2e/live.spec.ts`
- Modify: `src/app/t/[teamId]/layout.tsx`, `src/components/app-sidebar.tsx`

**Interfaces:**
- Consumes: browser client `src/lib/supabase/client.ts`, `formatActivity`, `relativeTime`, Task 2 publication.
- Produces: `<RealtimeRefresher teamId />` — one channel `team:{teamId}`, `postgres_changes` (`*`) on `songs, sections, lyric_ideas, activity` with filter `team_id=eq.{teamId}`; any event → `router.refresh()` debounced 400 ms; unsubscribes on unmount/team change. `<ActivityFeed teamId names />` — server component, last 20 rows, `formatActivity` + `relativeTime`, links to the song when `song_id` is live.

- [ ] **Step 1: Write failing tests** in `e2e/live.spec.ts` (`setupTeamWithMember`, both pages open on the same song, no reloads): member adds a section → owner sees it within 5 s; owner edits Verse chords → member sees the new chords within 5 s while the member's own unfocused fields are untouched; member's lyric idea appears in owner's "Son hareketler" as "…bölümüne söz ekledi"; owner creates a song → new tab appears for member.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Mount the refresher once in the team layout; feed under the member list in the sidebar.
- [ ] **Step 4: Run** `npm run test:e2e` (full suite), `npm test`, `npm run test:db`, `npm run lint`, `npm run build` — all pass.
- [ ] **Step 5: Commit** `feat: live updates and recent activity feed`
