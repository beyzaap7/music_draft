# Comments on Everything Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Any member can comment on every lyric idea, recording, section and song.

**Architecture:** `comments` gains `song_id` (always set) and `lyric_idea_id`; `section_id` becomes nullable. The insert trigger derives team, song and section from the most specific target. The song page loads a song's comments once and groups them by target.

**Tech Stack:** Next.js 16, Supabase (Postgres, RLS, pgTAP), Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-17-comments-everywhere-design.md

## Global Constraints
- Repo files in English; UI copy in Turkish, in `src/lib/i18n/tr.ts`.
- Old clients' inserts (`section_id, recording_id, at_sec, body`) keep working.
- Comment body: 1 to 2000 characters. Touch targets at least 44 px (`h-11`).

## Review Focus
- A target in another team: insert is rejected (Task 1).
- A lyric idea or recording sent with a different section: rejected (Task 1).
- Comment on something in a trashed song: `song_trashed` (Task 1).
- Closing a thread with a half-written comment: the draft is still there on reopening (Task 2).
- Comments that existed before the migration: `song_id` is backfilled (Task 1, checked by `not null`).

### Task 1: Database
**Files:** Create `supabase/migrations/20261217000010_comment_targets.sql`, `supabase/tests/comment_targets.test.sql`; regenerate `src/lib/supabase/database.types.ts`.

**Produces:** insertable columns `song_id, section_id, lyric_idea_id, recording_id, at_sec, body`; errors `comment_target_missing`, `comment_target_mismatch`, `recording_not_in_section`, `song_trashed`.

- [ ] Write pgTAP tests: a member comments on the owner's lyric, section recording, whole-song recording (with `at_sec`), section and song; derived ids are right; stranger, mismatch, no target, two targets and trashed song fail; deleting a lyric or recording removes its comments; the activity target of a song comment is only `song_title`.
- [ ] Run `npx supabase test db`; the new file fails.
- [ ] Write the migration, apply it with `npx supabase migration up`, regenerate types, rerun: all pass.
- [ ] Commit.

### Task 2: App
**Files:** Create `src/lib/comments.ts`, `src/components/comments/comment-thread.tsx`, `src/components/comments/comment-toggle.tsx`, `tests/unit/comments.test.ts`, `e2e/comments.spec.ts`. Modify `queries.ts`, `recordings/actions.ts`, `activity-format.ts`, `tr.ts`, `recording-item.tsx`, `section-recordings.tsx`, `song-recordings.tsx`, `lyric-ideas.tsx`, `section-table.tsx`, the song page, and the affected e2e specs. Delete `src/components/recordings/comments.tsx`.

**Produces:**
- `type CommentTarget = { songId: string } | { sectionId: string } | { lyricIdeaId: string } | { recordingId: string }`
- `groupComments(rows: CommentRow[]): { song: CommentView[]; sections, lyrics, recordings: Record<string, CommentView[]> }`
- `addComment({ target: CommentTarget, body, atSec? })`
- `<CommentThread target comments names time? onSeek? />`, `<CommentToggle>` with the same props

- [ ] Write unit tests for `groupComments` and for the activity sentence of a song comment; see them fail; implement; see them pass.
- [ ] Build the UI. Update e2e specs; add `e2e/comments.spec.ts` covering each target, live arrival, draft kept on close, and delete by another member.
- [ ] Run `npx tsc --noEmit`, `npm run lint`, `npm test`, `npx playwright test`: all pass.
- [ ] Commit.
