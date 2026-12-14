# Plan 2 deferred review findings

Minor findings from the Plan 2 final review (branch `plan-2-songs`, 2026-12-13).
Not blocking; revisit before opening the app to other bands.

| ID | Finding | Area |
|----|---------|------|
| M-1 | Sections/lyrics of a trashed song are still deletable via API | RLS |
| M-2 | Delete policies do not require current team membership | RLS |
| M-3 | `team_song_limit` reveals any team's plan | RPC |
| M-4 | Realtime DELETE events (PK only) reach all subscribers | Realtime |
| M-5 | Concurrent section adds can share a position | DB |
| M-6 | Concurrent lyric selection shows a generic error | UI |
| M-7 | Section delete errors are not shown | UI |
| M-8 | A stale refresh can briefly roll an idle field back | Autosave |
| M-9 | Free song limit is defined in both TS and SQL | Duplication |
| M-10 | Every autosave refreshes all open members' pages | Performance |

Suggested grouping: security (M-1..M-4) first, then data/UI (M-5..M-8), then cleanup (M-9, M-10).
