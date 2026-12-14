# Plan 5 – deferred review findings (minor)

From the final whole-branch review of `plan-5-ai`. None block merge.

1. `finish_ai_call` / `team_usage` RPC errors are ignored in `src/features/ai/actions.ts`: a failed finish leaves an uncounted answer, a failed usage read shows "Bugün 0/0". Log them at least.
2. AI can be called for a trashed song by calling the server action directly (`src/features/ai/explain.ts` does not check `song.deleted_at`).
3. The "Tarz" input comes after the explain buttons in `src/components/theory/harmony-assistant.tsx`; move it above the suggestions for keyboard / screen-reader order.
4. Settings page "Çıkar" buttons have no member name in their accessible name (`src/app/t/[teamId]/settings/page.tsx`); add an `aria-label`.
5. `src/lib/ai/provider.ts` has no `import 'server-only'`; add it so a client import fails the build.
6. CRLF→LF whole-file rewrites (`src/app/t/[teamId]/s/[songId]/page.tsx`, `harmony-assistant.tsx`); consider a `.gitattributes`.
7. Before opening sign-up (Plan 6): every new team gets 10 AI calls a day from one shared free-tier provider quota; consider a global/per-user cap.
