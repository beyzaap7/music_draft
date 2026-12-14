# Plan 4 – deferred review findings (minor)

From the final whole-branch review of `plan-4-theory`. None block merge.

1. Parallel colour drops extensions and slash bass (`Am7/G` → `A`, `Fmaj7` → `Fm`); keep suffix/bass or skip such chords (`src/lib/theory/suggest.ts`).
2. `toTimeline` drops empty bars, so `Am | | F` plays the wrong length (`src/lib/theory/chords.ts`).
3. "Ton tahmini: emin değilim" also shows under a valid user key; show it only without one (`src/components/theory/harmony-assistant.tsx`).
4. Secondary dominants (A7 in C) are labelled "tona yabancı"; consider a V/x fit (`src/lib/theory/keys.ts`).
5. Half-diminished shows `ii°` instead of `iiø`; augmented `III+` in minor is classed foreign.
6. Stopping playback closes the AudioContext abruptly (possible click); fade out first (`src/lib/audio/chord-player.ts`).
7. `src/lib/field-rules.ts` diff is a whole-file rewrite (line endings); normalise.
8. With an unreadable user key, chips are judged against a confident estimate without naming that key.
9. The estimate is spelled from fixed tonic lists (`Db`) even when the chords use sharps (`C#`).
