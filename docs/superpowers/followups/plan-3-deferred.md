# Plan 3 deferred review findings

Minor findings from the Plan 3 final review (branch `plan-3-recordings`, 2026-12-14). Not blocking.

| ID | Finding | Area |
|----|---------|------|
| R-1 | Recorder `start()` is not re-entrant: a double tap can start two recorders; the stream leaks if `createTake` throws | Recorder |
| R-2 | The `online` retry handler in pending takes has no `.catch` | UI |
| R-3 | `fileMime` rejects browser-reported `audio/mp3` / `audio/vnd.wave` although `.mp3`/`.wav` are accepted | Upload |
| R-4 | The team broadcast channel is public: anyone with a team uuid can trigger refreshes (consider a private channel) | Realtime |
| R-5 | `finish_recording` does not re-check membership or a trashed song | RPC |
| R-6 | Purging a pending row during an in-flight upload can leave an orphan storage object | Storage |
| R-7 | Section delete guard: `author_id <> auth.uid()` is NULL for departed authors (same as lyrics) | RLS |
| R-8 | Every audio `timeupdate` re-renders the section (4 Hz); throttle or use a ref | Performance |

Also open from the review: deletes made by cron are not announced live; pending takes show only on their own song page.
