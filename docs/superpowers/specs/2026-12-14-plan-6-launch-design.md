# Plan 6 — Own-band trial, then public sign-up (design)

Spec phase 6 of `2026-12-13-grup-sarki-calisma-alani-design.md`.

## Intent

Get the app live for our own band, then make it safe for other bands to sign up.
Sign-up itself already works (magic link → create team), so "opening" means hardening,
not building a new door.

## Goals

1. **Trial readiness:** merge stacked PRs #1 → #4 into `main`; a step-by-step go-live
   checklist (`supabase db push`, Vercel env vars, one SQL line to mark our team `pro`);
   an end-to-end browser smoke test on the live URL.
2. **Before opening to others:**
   - Close security findings: M-1..M-4 (plan 2), R-4 (private realtime channel),
     R-5 (`finish_recording` membership/trash check), plan-5 #2 (AI on a trashed song).
   - Global daily AI ceiling across all teams (config value, Europe/Berlin day like the
     per-team limit). When hit, users see "bugünlük AI kotası doldu"; per-team limits stay.
   - A one-screen landing page for signed-out visitors explaining the app, with a
     sign-in button (instead of redirecting straight to `/login`).
   - Set `NEXT_PUBLIC_CONTACT_EMAIL` (user provides value).

## Non-goals

- No in-app feedback feature: the user relays bugs found during the trial.
- No payments; `pro` stays a manual DB flag.
- Remaining minor UI/theory findings stay deferred unless cheap and touched anyway.

## Approaches

- **A (picked):** two stages in one plan — trial readiness first, hardening second;
  trial bugs reported by the user are fixed between stages.
- B: harden everything before anyone uses it — delays real feedback for no gain, since
  only our band can see our data.
- C: only go live, defer hardening to a later plan — leaves the known security gaps
  open the day another band signs up.

## Left to the builder

Exact SQL for policies/RPC fixes, how the global AI counter is stored (reuse `ai_usage`
or a separate row), landing page copy (Turkish UI) and layout using existing tokens.
