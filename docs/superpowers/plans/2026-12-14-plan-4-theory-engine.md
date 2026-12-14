# Plan 4 – Theory Engine + Harmony Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A rule-based theory engine (tonal.js) that parses each section's chord text, marks chords that do not fit the song key, suggests a key without ever asserting one it is unsure of, scores verse ↔ chorus contrast, proposes three kinds of chord progressions for a target section, plays any progression with a simple synth, and lets a member apply a suggestion — all in a "Harmony assistant" panel on the song page.

**Architecture:** All theory is pure TypeScript in `src/lib/theory/` (no I/O, fully unit-tested), computed in the browser from the song data the page already loads. The only schema change is two optional tag columns on `sections` (melody range, rhythm density) that go through the existing `save_field` compare-and-set. Playback is plain Web Audio (no Tone.js): a pure scheduler turns chords into note events, a small player plays them, one at a time. Applying a suggestion reuses the `saveField` server action, so a concurrent edit is never overwritten silently.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching pages), `tonal` (new dependency), Web Audio API, Supabase (migration + pgTAP), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md` (§2 anti-goal "teori motorunun yanlış akor/ton söylemesi", §5 theory engine, §8 "Teori motoru girdisi"). Earlier plans: `docs/superpowers/plans/2026-12-13-plan-2-songs-sections.md`, `…-plan-3-recordings.md`.

## Global Constraints

- Repo files in English; user-facing copy only in `src/lib/i18n/tr.ts` (Turkish), under a new `tr.theory` block (exact strings in Task 7).
- Branch: `plan-4-theory`, created from `plan-3-recordings` (PRs #1/#2 still open; stacked like before).
- Chords are free-text symbols (`Am7/G`, `Bbmaj7`, `F#m`) parsed with tonal; a symbol that does not parse is **marked and excluded** from every calculation (spec §8). The stored chord text is never rewritten except by an explicit "Uygula".
- The song key is entered by the user; the engine's estimate is only a hint. Fewer than 3 distinct chords or low confidence → "emin değilim", never a claim (spec §8). An unparseable key is reported as such, never guessed.
- Melody range and rhythm density are fixed labels: range `narrow|medium|wide` (dar/orta/geniş), rhythm `sparse|medium|dense` (seyrek/orta/yoğun); both optional (spec §8). No audio analysis.
- The theory engine is free and unlimited: no `ai_usage` counting, no network calls (AI layer is Plan 5).
- Permissions unchanged (spec §8): every member edits chords/tags and may apply a suggestion.
- Design tokens and a11y from Plan 1 (contrast ≥ 4.5:1, touch targets ≥ 44 px); fit is never shown by colour alone (text label or `sr-only` label too). Panel usable at 375 px width.
- Local toolchain: Docker CLI at `%LOCALAPPDATA%/Programs/DockerDesktop/resources/bin` (prepend to PATH before `supabase`). After the migration: `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`.

## Review Focus

1. Messy chord text — `Am-F-C-G`, `Am7/G`, `(x2)`, `H7`, `am`, double spaces, newlines → valid chords parsed, the rest marked "çözülemedi", nothing throws (Task 2 tests).
2. The key typed in other forms — `A minör`, `am`, `F#m`, `Bb major`, `La` → parsed or the "çözemedim" message; an unparseable key never silently becomes a wrong key (Task 3 tests).
3. Relative major/minor with no tonic cue (`F C G`), or only 2 distinct chords → "emin değilim", no key asserted (Task 3 tests).
4. "Uygula" while another member changed the same section's chords → conflict message, nothing overwritten, bars not changed either (Task 6 test on `applySuggestion`).
5. Pressing "Dinle" on a second suggestion while the first plays, or leaving the page → the first stops; sounds never overlap (Task 5 test on the player with a fake AudioContext).

---

## File Structure

| Path | Responsibility |
|---|---|
| `supabase/migrations/20261214000007_section_tags.sql` | `sections.melody_range`, `sections.rhythm_density`, grants, `save_field` mapping |
| `supabase/tests/section_tags.test.sql` | pgTAP |
| `src/lib/theory/chords.ts` | chord text → tokens, timeline |
| `src/lib/theory/keys.ts` | key parsing, label, chord fit + roman numeral, key estimate |
| `src/lib/theory/contrast.ts` | contrast score |
| `src/lib/theory/suggest.ts` | three suggestion kinds |
| `src/lib/theory/apply.ts` | apply a suggestion via injected compare-and-set |
| `src/lib/theory/analyze.ts` | song-level analysis for the UI, default target/compare |
| `src/lib/audio/voicing.ts` | timeline → note events (pure) |
| `src/lib/audio/chord-player.ts` | Web Audio player, single instance |
| `src/components/theory/chord-fit-line.tsx` | fit chips under a section's chords |
| `src/components/theory/listen-button.tsx` | Dinle/Durdur |
| `src/components/theory/harmony-assistant.tsx` | the panel |
| Modify: `src/lib/field-rules.ts`, `src/features/songs/queries.ts`, `src/components/songs/section-row.tsx`, `src/components/songs/section-table.tsx`, `src/app/t/[teamId]/s/[songId]/page.tsx`, `src/lib/i18n/tr.ts` | wiring |
| `tests/unit/theory-*.test.ts`, `tests/unit/voicing.test.ts`, `tests/unit/chord-player.test.ts` | Vitest |
| `e2e/theory.spec.ts` | Playwright |

---

### Task 1: Section tags (melody range, rhythm density)

**Files:**
- Create: `supabase/migrations/20261214000007_section_tags.sql`, `supabase/tests/section_tags.test.sql`
- Modify: `src/lib/field-rules.ts`, `tests/unit/field-rules.test.ts`, `src/features/songs/queries.ts`, `src/components/songs/section-row.tsx`, `src/lib/i18n/tr.ts`, `src/lib/supabase/database.types.ts` (generated)

**Interfaces:**
- Produces: `MELODY_RANGES = ['narrow','medium','wide'] as const`, `RHYTHM_DENSITIES = ['sparse','medium','dense'] as const` exported from `src/lib/field-rules.ts`; `SectionDetail` gains `melody_range: string | null; rhythm_density: string | null`.

- [ ] **Step 1: Branch** — `git switch -c plan-4-theory`.

- [ ] **Step 2: Write the failing pgTAP test** `supabase/tests/section_tags.test.sql`, same setup style as `songs_rls.test.sql` (two users, a team, a song, a section; act as a member):
  - `save_field('sections', <id>, 'melody_range', null, 'wide') ->> 'status' = 'saved'`
  - `save_field('sections', <id>, 'rhythm_density', null, 'dense') ->> 'status' = 'saved'`
  - `throws_ok` updating `melody_range` to `'huge'` (check violation, `23514`)
  - `save_field(..., 'melody_range', 'wide', null) ->> 'status' = 'saved'` (back to unset)
  - a non-member's `save_field` on the section returns `'missing'` (RLS).

- [ ] **Step 3: Run** `npx supabase test db` → FAIL (`field_not_editable` / column missing).

- [ ] **Step 4: Migration** `20261214000007_section_tags.sql`:
  - `alter table public.sections add column melody_range text check (melody_range in ('narrow','medium','wide')), add column rhythm_density text check (rhythm_density in ('sparse','medium','dense'));`
  - `grant update (melody_range, rhythm_density) on public.sections to authenticated;`
  - `create or replace function public.save_field(...)`: copy the body from `20261213000005_review_fixes.sql` unchanged, adding `when 'sections.melody_range' then 'text'` and `when 'sections.rhythm_density' then 'text'`; keep its revoke/grant lines.
  - Reset local DB (`npx supabase db reset`), regenerate types.

- [ ] **Step 5: Run** `npx supabase test db` → PASS (all files).

- [ ] **Step 6: Field rules test** in `tests/unit/field-rules.test.ts`:

```ts
it('accepts optional section tags', () => {
  expect(validateField('sections', 'melody_range', 'wide')).toEqual({ ok: true, value: 'wide' });
  expect(validateField('sections', 'melody_range', '')).toEqual({ ok: true, value: null });
  expect(validateField('sections', 'rhythm_density', 'dense')).toEqual({ ok: true, value: 'dense' });
  expect(validateField('sections', 'rhythm_density', 'fast').ok).toBe(false);
});
```

  Run `npx vitest run tests/unit/field-rules.test.ts` → FAIL.

- [ ] **Step 7: Implement** an `optionalOneOf(values)` rule (`''` → `null`, else as `oneOf`) and the two `sections` rules; export the two const arrays. Run the test → PASS.

- [ ] **Step 8: Wire** — `getSong` selects and returns `melody_range, rhythm_density`; `SectionRow` shows two `AutosaveField variant="select"` under the section name, options `[{value:'', label: tr.theory.unset}, …]` with labels `tr.theory.melodyRange` / `tr.theory.rhythmDensity` and option labels from `tr.theory.ranges` / `tr.theory.densities` (add these keys to `tr.theory` now; full block in Task 7).

- [ ] **Step 9: Verify** `npx tsc --noEmit` and `npm run lint` clean.

- [ ] **Step 10: Commit** — `git add -A supabase src tests && git commit -m "feat: melody range and rhythm density tags on sections"`

---

### Task 2: Chord parsing and timeline

**Files:**
- Create: `src/lib/theory/chords.ts`, `tests/unit/theory-chords.test.ts`
- Modify: `package.json` (`npm i tonal`)

**Interfaces:**
- Produces:

```ts
export type Quality = 'major' | 'minor' | 'diminished' | 'augmented' | 'other';
export type ParsedChord = {
  symbol: string;        // as typed, e.g. 'Am7/G'
  root: string;          // pitch class as typed, normalized ♯→#, ♭→b: 'A', 'Bb', 'F#'
  rootPc: number;        // chroma 0–11
  quality: Quality;
  tones: number[];       // chroma of chord tones (without slash bass), unique
  bassPc: number | null; // slash bass chroma, null if none
};
export type ChordToken = { raw: string; bar: number | null; chord: ParsedChord | null }; // chord null = unknown
export function parseChord(symbol: string): ParsedChord | null;
export function parseChordText(text: string): ChordToken[];
export const knownChords: (tokens: ChordToken[]) => ParsedChord[];
export function hasBars(text: string): boolean; // contains '|'
export type TimedChord = { chord: ParsedChord; beats: number };
export function toTimeline(text: string, barsPerChord: number, beatsPerBar?: number /* 4 */): TimedChord[];
```

Rules (decided here):
- Separators: whitespace, `,`, `|`. `|` also starts a new bar: `bar` = 0-based bar index when the text has `|`, else `null`.
- A token that fails `parseChord` but contains `-` is split on `-` and each part parsed (`Am-F-C-G` → four chords); otherwise it is one unknown token.
- Repeat markers matching `/^\(?[x×]\d+\)?$/i` are dropped (neither chord nor unknown).
- `parseChord`: `Chord.get(symbol)` from `tonal`; `empty` → `null`. Quality from tonal's `quality` (`Major`/`Minor`/`Diminished`/`Augmented`, anything else → `other`). Chroma via `Note.chroma`.
- `toTimeline`: unknown tokens skipped. No bars → each chord lasts `barsPerChord * beatsPerBar` beats. With bars → each non-empty bar lasts `beatsPerBar`, split evenly among its known chords; `barsPerChord` ignored.

- [ ] **Step 1: Write the failing tests**

```ts
it('parses symbols with slash bass and extensions', () => {
  const c = parseChord('Am7/G')!;
  expect([c.root, c.rootPc, c.quality, c.bassPc]).toEqual(['A', 9, 'minor', 7]);
  expect(c.tones.sort((a, b) => a - b)).toEqual([0, 4, 7, 9]);
  expect(parseChord('Bbmaj7')!.quality).toBe('major');
  expect(parseChord('F#m')!.rootPc).toBe(6);
  expect(parseChord('Bdim')!.quality).toBe('diminished');
  expect(parseChord('H7')).toBeNull();
});
it('tokenizes messy text and marks unknowns', () => {
  const t = parseChordText('Am-F-C-G  (x2)\nH7, am');
  expect(t.map((x) => x.raw)).toEqual(['Am', 'F', 'C', 'G', 'H7', 'am']);
  expect(t.map((x) => x.chord === null)).toEqual([false, false, false, false, true, true]);
  expect(parseChordText('')).toEqual([]);
});
it('records bars', () => {
  expect(parseChordText('Am F | C G').map((x) => x.bar)).toEqual([0, 0, 1, 1]);
  expect(parseChordText('Am F').map((x) => x.bar)).toEqual([null, null]);
});
it('builds a timeline', () => {
  expect(toTimeline('Am F ?? C', 2).map((x) => [x.chord.symbol, x.beats])).toEqual([['Am', 8], ['F', 8], ['C', 8]]);
  expect(toTimeline('Am F | C', 3).map((x) => x.beats)).toEqual([2, 2, 4]);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/theory-chords.test.ts` → FAIL (module missing). If tonal parses `H7` or `am` on the installed version, keep the test and reject those in `parseChord` (root must match `/^[A-G]/`).

- [ ] **Step 3: Implement** `src/lib/theory/chords.ts` per the rules above.

- [ ] **Step 4: Run** the test → PASS.

- [ ] **Step 5: Commit** — `git add package.json package-lock.json src/lib/theory/chords.ts tests/unit/theory-chords.test.ts && git commit -m "feat: chord text parsing and timeline"`

---

### Task 3: Keys — parse, fit, roman numeral, estimate

**Files:**
- Create: `src/lib/theory/keys.ts`, `tests/unit/theory-keys.test.ts`

**Interfaces:**
- Consumes: `ParsedChord`, `parseChord` (Task 2).
- Produces:

```ts
export type Mode = 'major' | 'minor';
export type MusicKey = { tonic: string; tonicPc: number; mode: Mode };
export function parseKey(text: string | null): MusicKey | null;
export function keyLabel(k: MusicKey): string; // 'Am', 'C', 'F#m'
export type Fit = 'diatonic' | 'dominant' | 'borrowed' | 'foreign';
export function chordFit(chord: ParsedChord, key: MusicKey): { fit: Fit; roman: string };
export type KeyEstimate = { key: MusicKey; confident: boolean };
export function estimateKey(chords: ParsedChord[]): KeyEstimate | null; // null when no chords
```

Rules (decided here):
- `parseKey`: `/^\s*([A-Ga-g])\s*(#|♯|b|♭)?\s*(.*?)\s*$/`; tonic letter upper-cased. Rest: `''`, `M`, `maj`, `major`, `majör`, `dur` → major; `m`, `-`, `min`, `minor`, `minör`, `moll` → minor (case-insensitive except `M` vs `m`). Anything else → `null`.
- Scales relative to tonic: major `[0,2,4,5,7,9,11]`, natural minor `[0,2,3,5,7,8,10]`, harmonic minor `[0,2,3,5,7,8,11]`. A chord's pitch set = `tones ∪ {bassPc}`.
- `chordFit` in order: all pcs in key scale → `diatonic`; minor key, pcs ⊆ harmonic minor and root interval ∈ {7, 11} → `dominant` (spec: "Am tonunda E = dominant, geçerli"); pcs ⊆ parallel mode's scale → `borrowed`; else `foreign`.
- Roman: root interval in the key's scale → `I…VII` by scale degree; otherwise from `{1:'bII',2:'II',3:'bIII',4:'III',6:'#IV',8:'bVI',9:'VI',10:'bVII',11:'VII'}` (covers every non-scale interval of both modes). Minor/diminished quality → lower case; diminished adds `°`, augmented adds `+`.
- `estimateKey` (candidates: majors `C Db D Eb E F F# G Ab A Bb B`, minors `C C# D Eb E F F# G G# A Bb B`, majors first, first strict maximum wins):

```
score(K) = Σ over chords (occurrences): diatonic 2, dominant 2, borrowed 0.5, foreign 0
         + 1.5 if the first chord is K's tonic chord (rootPc = tonicPc and quality = mode)
         + 1.5 if the last chord is K's tonic chord
confident = distinct (rootPc, quality) pairs ≥ 3
         && best / (2n + 3) ≥ 0.6        (n = number of chords)
         && best − secondBest ≥ 1
```

- [ ] **Step 1: Write the failing tests**

```ts
const chords = (s: string) => s.split(' ').map((x) => parseChord(x)!);
it('parses key spellings', () => {
  expect(keyLabel(parseKey('Am')!)).toBe('Am');
  expect(keyLabel(parseKey('a minör')!)).toBe('Am');
  expect(keyLabel(parseKey('F#m')!)).toBe('F#m');
  expect(keyLabel(parseKey('Bb major')!)).toBe('Bb');
  expect(keyLabel(parseKey('C')!)).toBe('C');
  for (const bad of ['La', 'X', 'A dorian', '', null]) expect(parseKey(bad)).toBeNull();
});
it('labels fit and roman numerals', () => {
  const am = parseKey('Am')!;
  const fit = (s: string) => chordFit(parseChord(s)!, am);
  expect(fit('F')).toEqual({ fit: 'diatonic', roman: 'VI' });
  expect(fit('E')).toEqual({ fit: 'dominant', roman: 'V' });
  expect(fit('E7')).toEqual({ fit: 'dominant', roman: 'V' });
  expect(fit('G#dim')).toEqual({ fit: 'dominant', roman: 'vii°' });
  expect(fit('D')).toEqual({ fit: 'borrowed', roman: 'IV' });
  expect(fit('Bb')).toEqual({ fit: 'foreign', roman: 'bII' });
  expect(chordFit(parseChord('Bb')!, parseKey('C')!)).toEqual({ fit: 'borrowed', roman: 'bVII' });
  expect(chordFit(parseChord('Am7/G')!, parseKey('C')!).fit).toBe('diatonic');
});
it('estimates only when sure', () => {
  expect(estimateKey(chords('Am F C G'))).toMatchObject({ key: { tonic: 'A', mode: 'minor' }, confident: true });
  expect(estimateKey(chords('C G Am F'))).toMatchObject({ key: { tonic: 'C', mode: 'major' }, confident: true });
  expect(estimateKey(chords('Am Dm E Am'))).toMatchObject({ key: { tonic: 'A', mode: 'minor' }, confident: true });
  expect(estimateKey(chords('F C G'))!.confident).toBe(false);   // C vs Am tie
  expect(estimateKey(chords('Am E Am E'))!.confident).toBe(false); // 2 distinct
  expect(estimateKey(chords('C F# Bb E'))!.confident).toBe(false);
  expect(estimateKey([])).toBeNull();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/theory-keys.test.ts` → FAIL.
- [ ] **Step 3: Implement** `src/lib/theory/keys.ts` per the rules.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: key parsing, chord fit and key estimate"` (add the two files).

---

### Task 4: Contrast score and suggestions

**Files:**
- Create: `src/lib/theory/contrast.ts`, `src/lib/theory/suggest.ts`, `tests/unit/theory-contrast.test.ts`, `tests/unit/theory-suggest.test.ts`

**Interfaces:**
- Consumes: Tasks 2–3; `MELODY_RANGES`, `RHYTHM_DENSITIES` (Task 1).
- Produces:

```ts
// contrast.ts
export type MelodyRange = 'narrow' | 'medium' | 'wide';
export type RhythmDensity = 'sparse' | 'medium' | 'dense';
export type ContrastInput = { chords: ParsedChord[]; melodyRange: MelodyRange | null; rhythmDensity: RhythmDensity | null };
export type Contrast = {
  score: number | null; // 0–100, rounded
  level: 'low' | 'medium' | 'high' | null;
  parts: { chords: number | null; range: number | null; rhythm: number | null }; // each 0–1
};
export function contrastScore(a: ContrastInput, b: ContrastInput): Contrast;

// suggest.ts
export type SuggestionKind = 'startElsewhere' | 'parallelColor' | 'fasterChange';
export type Suggestion = { kind: SuggestionKind; chordsText: string; barsPerChord: number; chords: ParsedChord[] };
export function suggestFor(
  target: { chordsText: string; barsPerChord: number },
  key: MusicKey | null,
  compareFirst: ParsedChord | null,
): Suggestion[]; // order: startElsewhere, parallelColor, fasterChange; absent kinds omitted
```

Rules (decided here):
- Contrast: chord identity = `rootPc:quality`. `parts.chords = 0.75·(1 − Jaccard(sets)) + 0.25·(first chords differ ? 1 : 0)`, `null` if either side has no chords. `parts.range = |idx(a) − idx(b)| / 2` (index in the const arrays), `null` if either tag is null; rhythm the same. Weights chords 0.5, range 0.25, rhythm 0.25, renormalized over non-null parts; all null → score/level null. Level: `< 35` low, `≤ 65` medium, else high.
- Suggestions need ≥ 2 known chords in the target (else `[]`). Output text joins chord symbols with a space; bars with ` | `; unknown tokens are dropped.
  - `startElsewhere` (only without bars): rotate the known chords by the smallest `k ≥ 1` whose chord differs (`rootPc:quality`) from the first chord and from `compareFirst`; none → omitted. `barsPerChord` unchanged.
  - `parallelColor` (needs `key`; bars kept): minor key → every chord with `rootPc = tonicPc` and quality minor becomes the major triad `<tonic>` (`Am7` → `A`); major key → every major chord a fourth above the tonic becomes the minor triad (`F` → `Fm` in C). No chord changed → omitted.
  - `fasterChange` (only without bars): `barsPerChord ≥ 2` → same chords, `floor(barsPerChord / 2)`; `barsPerChord = 1` and ≥ 3 chords → chords paired two per bar (`Am F | C G`; odd count leaves the last alone), `barsPerChord` 1 (with only 2 chords the result would be a single bar without `|`, which reads as one chord per bar → omitted).

- [ ] **Step 1: Write the failing contrast tests**

```ts
const inp = (s: string, r: MelodyRange | null = null, d: RhythmDensity | null = null) =>
  ({ chords: parseChordText(s).flatMap((t) => (t.chord ? [t.chord] : [])), melodyRange: r, rhythmDensity: d });
it('is zero for identical sections', () => {
  expect(contrastScore(inp('Am F C G', 'narrow', 'sparse'), inp('Am F C G', 'narrow', 'sparse'))).toMatchObject({ score: 0, level: 'low' });
});
it('weighs chords, range and rhythm', () => {
  expect(contrastScore(inp('Am F C G', 'narrow', 'sparse'), inp('C G Am F', 'wide', 'dense'))).toMatchObject({ score: 63, level: 'medium' });
});
it('renormalizes when tags are missing', () => {
  expect(contrastScore(inp('Am Dm'), inp('C G'))).toMatchObject({ score: 100, level: 'high', parts: { range: null, rhythm: null } });
  expect(contrastScore(inp(''), inp('C G')).score).toBeNull();
});
```

- [ ] **Step 2: Write the failing suggestion tests**

```ts
const am = parseKey('Am')!;
const texts = (s: Suggestion[]) => s.map((x) => [x.kind, x.chordsText, x.barsPerChord]);
it('offers the three kinds', () => {
  expect(texts(suggestFor({ chordsText: 'Am F C G', barsPerChord: 1 }, am, parseChord('F')))).toEqual([
    ['startElsewhere', 'C G Am F', 1],
    ['parallelColor', 'A F C G', 1],
    ['fasterChange', 'Am F | C G', 1],
  ]);
  expect(texts(suggestFor({ chordsText: 'C F G', barsPerChord: 2 }, parseKey('C')!, null))).toEqual([
    ['startElsewhere', 'F G C', 2],
    ['parallelColor', 'C Fm G', 2],
    ['fasterChange', 'C F G', 1],
  ]);
});
it('keeps bars and skips what does not apply', () => {
  expect(texts(suggestFor({ chordsText: 'Am F | C', barsPerChord: 1 }, am, null))).toEqual([['parallelColor', 'A F | C', 1]]);
  expect(suggestFor({ chordsText: 'Am', barsPerChord: 1 }, am, null)).toEqual([]);
  expect(suggestFor({ chordsText: 'Am F', barsPerChord: 1 }, null, null).map((x) => x.kind)).toEqual(['startElsewhere']);
});
```

- [ ] **Step 3: Run** `npx vitest run tests/unit/theory-contrast.test.ts tests/unit/theory-suggest.test.ts` → FAIL.
- [ ] **Step 4: Implement** both modules per the rules.
- [ ] **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat: contrast score and progression suggestions"`

---

### Task 5: Chord playback

**Files:**
- Create: `src/lib/audio/voicing.ts`, `src/lib/audio/chord-player.ts`, `tests/unit/voicing.test.ts`, `tests/unit/chord-player.test.ts`

**Interfaces:**
- Consumes: `TimedChord` (Task 2).
- Produces:

```ts
// voicing.ts
export type NoteEvent = { midi: number; start: number; duration: number }; // seconds
export const DEFAULT_BPM = 90;
export function scheduleChords(timeline: TimedChord[], bpm: number | null): NoteEvent[];

// chord-player.ts
export type AudioCtxLike = Pick<AudioContext, 'currentTime' | 'destination' | 'createOscillator' | 'createGain' | 'close'>;
export function playEvents(events: NoteEvent[], makeCtx?: () => AudioCtxLike): { stop(): void; done: Promise<void> };
```

Rules: bpm `null` → 90, clamped to 40–240; seconds per beat = 60 / bpm; at most the first 32 chords. Bass note = (`bassPc ?? rootPc`) placed in MIDI 40–51; chord tones each at the lowest MIDI ≥ 57 with that chroma; per chord, events are emitted bass first, then tones ascending. `playEvents`: one triangle oscillator + gain per note (attack 0.02 s, release 0.1 s, peak gain `0.15 / notes in that chord`); calling `playEvents` again stops the previous playback first (module-level current handle); `done` resolves when the last note ends or on `stop()`; `stop()` closes the context. No context available (`typeof AudioContext === 'undefined'` and no `makeCtx`) → throws `Error('audio_unavailable')`.

- [ ] **Step 1: Write the failing tests**

```ts
// voicing.test.ts
it('schedules bass + close voicing at the song tempo', () => {
  const ev = scheduleChords(toTimeline('Am C/G', 1), 120);
  expect(ev.filter((e) => e.start === 0).map((e) => e.midi)).toEqual([45, 57, 60, 64]); // A2, A3 C4 E4
  expect(ev.filter((e) => e.start === 2).map((e) => e.midi)).toEqual([43, 60, 64, 67]); // G2 bass, C4 E4 G4
  expect(ev.every((e) => e.duration === 2)).toBe(true);
});
it('defaults and clamps tempo', () => {
  expect(scheduleChords(toTimeline('C', 1), null)[0].duration).toBeCloseTo(4 * 60 / 90);
  expect(scheduleChords(toTimeline('C', 1), 1000)[0].duration).toBeCloseTo(1);
});

// chord-player.test.ts — fake context counting oscillators and close() calls
it('stops the previous playback when a new one starts', () => {
  const a = fakeCtx(), b = fakeCtx();
  playEvents([{ midi: 60, start: 0, duration: 1 }], () => a);
  playEvents([{ midi: 62, start: 0, duration: 1 }], () => b);
  expect(a.closed).toBe(true);
  expect(b.closed).toBe(false);
});
it('stop() resolves done', async () => {
  const p = playEvents([{ midi: 60, start: 0, duration: 10 }], fakeCtx);
  p.stop();
  await expect(p.done).resolves.toBeUndefined();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/voicing.test.ts tests/unit/chord-player.test.ts` → FAIL.
- [ ] **Step 3: Implement** both modules (`done` timer via `setTimeout` for the total length; clear it on stop).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: chord playback with web audio"`

---

### Task 6: Song analysis and applying a suggestion

**Files:**
- Create: `src/lib/theory/analyze.ts`, `src/lib/theory/apply.ts`, `tests/unit/theory-analyze.test.ts`, `tests/unit/theory-apply.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4; `SaveFieldInput`/`SaveFieldResult` types from `src/features/songs/actions.ts` (status `'saved' | 'conflict' | 'gone' | 'error'`).
- Produces:

```ts
// analyze.ts
export type SectionInput = {
  id: string; name: string; kind: string; chords: string; barsPerChord: number;
  melodyRange: MelodyRange | null; rhythmDensity: RhythmDensity | null;
};
export type TokenView = { raw: string; fit: Fit | 'unknown' | null; roman: string | null }; // fit null = no key
export type SongAnalysis = {
  userKey: MusicKey | null;
  userKeyInvalid: boolean;          // key text present but unparseable
  estimate: KeyEstimate | null;     // from all sections' chords in position order
  key: MusicKey | null;             // userKey ?? (estimate?.confident ? estimate.key : null)
  tokens: Record<string, TokenView[]>; // by section id
};
export function analyzeSong(keyText: string | null, sections: SectionInput[]): SongAnalysis;
export function defaultPair(sections: SectionInput[]): { targetId: string | null; compareId: string | null };

// apply.ts
export type ApplyResult = 'applied' | 'conflict' | 'gone' | 'error';
export async function applySuggestion(
  section: { id: string; chords: string; barsPerChord: number },
  s: Suggestion,
  save: (input: SaveFieldInput) => Promise<SaveFieldResult>,
): Promise<ApplyResult>;
```

Rules: `defaultPair` — target = first `chorus`, else the first section; compare = first `verse` if target is not a verse, else first `chorus`; never the target itself; `null` when none. `applySuggestion` saves `chords` (expected = `section.chords`); only if that returns `saved` and `s.barsPerChord !== section.barsPerChord` it saves `bars_per_chord` (expected = `String(section.barsPerChord)`). Any non-`saved` status stops and is returned (`conflict` → `'conflict'`, `gone` → `'gone'`, else `'error'`).

- [ ] **Step 1: Write the failing tests**

```ts
// analyze
const sec = (id: string, kind: string, chords: string) =>
  ({ id, name: id, kind, chords, barsPerChord: 1, melodyRange: null, rhythmDensity: null });
it('uses the user key and marks fit', () => {
  const a = analyzeSong('Am', [sec('v', 'verse', 'Am F E ??')]);
  expect(a.tokens.v.map((t) => t.fit)).toEqual(['diatonic', 'diatonic', 'dominant', 'unknown']);
  expect(a.tokens.v[2].roman).toBe('V');
});
it('never invents a key', () => {
  const bad = analyzeSong('La', [sec('v', 'verse', 'F C G')]);
  expect(bad).toMatchObject({ userKeyInvalid: true, key: null });
  expect(bad.tokens.v.map((t) => t.fit)).toEqual([null, null, null]);
  expect(analyzeSong(null, [sec('v', 'verse', 'Am F C G')]).key).toMatchObject({ tonic: 'A', mode: 'minor' });
});
it('picks chorus as target and verse to compare', () => {
  expect(defaultPair([sec('v', 'verse', ''), sec('c', 'chorus', '')])).toEqual({ targetId: 'c', compareId: 'v' });
  expect(defaultPair([sec('v', 'verse', '')])).toEqual({ targetId: 'v', compareId: null });
  expect(defaultPair([])).toEqual({ targetId: null, compareId: null });
});

// apply
it('stops on a chords conflict and never touches bars', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'conflict', current: 'Dm G', by: 'Deniz' });
  const s = { kind: 'fasterChange', chordsText: 'C F G', barsPerChord: 1, chords: [] } as Suggestion;
  expect(await applySuggestion({ id: 's1', chords: 'C F G', barsPerChord: 2 }, s, save)).toBe('conflict');
  expect(save).toHaveBeenCalledTimes(1);
});
it('saves chords then bars', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'saved', value: '' });
  const s = { kind: 'fasterChange', chordsText: 'C F G', barsPerChord: 1, chords: [] } as Suggestion;
  expect(await applySuggestion({ id: 's1', chords: 'C F G', barsPerChord: 2 }, s, save)).toBe('applied');
  expect(save.mock.calls.map((c) => [c[0].field, c[0].expected, c[0].next])).toEqual([['chords', 'C F G', 'C F G'], ['bars_per_chord', '2', '1']]);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/theory-analyze.test.ts tests/unit/theory-apply.test.ts` → FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** → PASS; then `npm test` (whole unit suite) → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: song analysis and suggestion apply"`

---

### Task 7: Fit marks in the section table + copy

**Files:**
- Create: `src/components/theory/chord-fit-line.tsx`
- Modify: `src/lib/i18n/tr.ts`, `src/components/songs/section-table.tsx`, `src/components/songs/section-row.tsx`

**Interfaces:**
- Consumes: `analyzeSong`, `TokenView` (Task 6).
- Produces: `toSectionInput(s: SectionDetail): SectionInput` exported from `src/components/songs/section-table.tsx` (used again in Task 8, name = label or kind name); `SectionRow` gains an optional `chordFit?: React.ReactNode` slot rendered under the chords field.

- [ ] **Step 1: Add `tr.theory`** (exact copy):

```ts
theory: {
  title: 'Armoni asistanı',
  keyGiven: (k: string) => `Ton: ${k}`,
  keyInvalid: (raw: string) => `"${raw}" tonunu çözemedim. Örnek: Am, C, F#m.`,
  noKey: 'Ton belirsiz. Şarkının tonunu girersen akorları tona göre işaretlerim.',
  estimate: (k: string) => `Akorlar ${k} tonuna benziyor.`,
  estimateDiffers: (k: string) => `Akorlar daha çok ${k} tonuna benziyor.`,
  estimateUnsure: 'Ton tahmini: emin değilim.',
  target: 'Hedef bölüm',
  compare: 'Karşılaştır',
  contrast: 'Kontrast',
  contrastLevels: { low: 'düşük', medium: 'orta', high: 'yüksek' },
  contrastNeedsChords: 'Kontrast için iki bölümde de akor gerekli.',
  contrastParts: { chords: 'Akor farkı', range: 'Melodi aralığı', rhythm: 'Ritim yoğunluğu' },
  kinds: {
    startElsewhere: 'Farklı akordan giriş',
    parallelColorMinor: 'Paralel majör rengi',
    parallelColorMajor: 'Paralel minör rengi',
    fasterChange: 'Aynı akorlar, hızlı değişim',
  },
  noSuggestions: 'Öneri için hedef bölümde en az iki akor gerekli.',
  listen: 'Dinle',
  stop: 'Durdur',
  apply: 'Uygula',
  applied: 'Öneri uygulandı.',
  applyConflict: 'Bölüm bu arada değişti; yenisine bakıp tekrar dene.',
  audioUnavailable: 'Bu tarayıcı ses çalamıyor.',
  fit: { diatonic: 'tonda', dominant: 'dominant', borrowed: 'ödünç', foreign: 'tona yabancı', unknown: 'çözülemedi' },
  melodyRange: 'Melodi aralığı',
  rhythmDensity: 'Ritim',
  ranges: { narrow: 'dar', medium: 'orta', wide: 'geniş' },
  densities: { sparse: 'seyrek', medium: 'orta', dense: 'yoğun' },
  unset: '—',
},
```

- [ ] **Step 2: `ChordFitLine({ tokens }: { tokens: TokenView[] })`** — a wrapped list of chips (`font-mono`), each `raw` plus roman numeral (muted) when present. `foreign` and `unknown` chips get a visible marker (`foreign`: warning colour + `!`; `unknown`: dashed border + `?`) and every chip carries its fit label `tr.theory.fit[...]` as `sr-only` text and `title`. Renders nothing for an empty list. `data-testid="chord-chip"`, `data-chord={raw}`, `data-fit={fit ?? 'none'}`.
- [ ] **Step 3: Wire** — `SectionTable` computes `analyzeSong(detail.song.key, sections.map(toSectionInput))` with `useMemo` and passes `<ChordFitLine tokens={analysis.tokens[s.id]} />` into each row's `chordFit` slot.

- [ ] **Step 4: Verify** `npx tsc --noEmit`, `npm run lint`, `npm test` clean; open a song in `npm run dev`, type `Am F Bb ??` with key `Am` and see `Bb` marked "tona yabancı" and `??` "çözülemedi".

- [ ] **Step 5: Commit** — `git commit -m "feat: mark chord fit in the section table"`

---

### Task 8: Harmony assistant panel + e2e

**Files:**
- Create: `src/components/theory/listen-button.tsx`, `src/components/theory/harmony-assistant.tsx`, `e2e/theory.spec.ts`
- Modify: `src/app/t/[teamId]/s/[songId]/page.tsx`

**Interfaces:**
- Consumes: everything above; `saveField` server action; `toSectionInput` (Task 7).
- Produces: `ListenButton({ timeline, bpm }: { timeline: TimedChord[]; bpm: number | null })`, `HarmonyAssistant({ song, sections }: { song: SongDetail['song']; sections: SectionDetail[] })`.

- [ ] **Step 1: Write the failing e2e** `e2e/theory.spec.ts` (helpers from `e2e/helpers.ts`):

```ts
test('assistant marks fit, suggests, plays and applies', async ({ page }) => {
  await signIn(page, uniqueEmail('theory'));
  await createTeam(page, 'Teori Grubu');
  await createSong(page, 'Gece Treni');
  await page.getByLabel('Ton').fill('Am');
  await addSection(page, 'verse');
  await addSection(page, 'chorus');
  await sectionRow(page, 'Verse').getByLabel('Akorlar').fill('Am F C G');
  await sectionRow(page, 'Nakarat').getByLabel('Akorlar').fill('Am Bb E');
  await settle(page);

  const chorus = sectionRow(page, 'Nakarat');
  await expect(chorus.locator('[data-testid="chord-chip"][data-chord="Bb"]')).toHaveAttribute('data-fit', 'foreign');
  await expect(chorus.locator('[data-testid="chord-chip"][data-chord="E"]')).toHaveAttribute('data-fit', 'dominant');

  const panel = page.getByRole('complementary', { name: 'Armoni asistanı' });
  await expect(panel.getByLabel('Hedef bölüm')).toHaveValue(/.+/); // chorus preselected
  await expect(panel.getByText('Kontrast')).toBeVisible();

  const faster = panel.getByRole('article').filter({ hasText: 'Aynı akorlar, hızlı değişim' });
  await faster.getByRole('button', { name: 'Dinle' }).click();
  await expect(faster.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await faster.getByRole('button', { name: 'Uygula' }).click();
  await expect(chorus.getByLabel('Akorlar')).toHaveValue('Am Bb | E');

  await chorus.getByLabel('Melodi aralığı').selectOption('wide');
  await sectionRow(page, 'Verse').getByLabel('Melodi aralığı').selectOption('narrow');
  await settle(page);
  await expect(panel.getByText('Melodi aralığı')).toBeVisible();
});
```

- [ ] **Step 2: Run** `npx playwright test e2e/theory.spec.ts` → FAIL (no panel).

- [ ] **Step 3: `ListenButton`** — toggles `Dinle`/`Durdur` (`aria-pressed`), calls `playEvents(scheduleChords(timeline, bpm))`, resets when `done` resolves, stops on unmount; `audio_unavailable` → `toast(tr.theory.audioUnavailable)`. Disabled when `timeline` is empty. Size ≥ 44 px.

- [ ] **Step 4: `HarmonyAssistant`** — `<aside aria-label={tr.theory.title}>` card containing, top to bottom:
  1. Key line: `keyGiven` / `keyInvalid` / `noKey`; then `estimate` (no user key, confident), `estimateDiffers` (user key set, confident estimate with a different key), or `estimateUnsure` (estimate exists, not confident).
  2. Two selects (`Hedef bölüm`, `Karşılaştır`; compare has an empty option `—`), initialised from `defaultPair`, kept in state; if a selected id disappears, fall back to `defaultPair`.
  3. Contrast for target vs compare: `Kontrast: <score> (<level>)` plus each non-null part as a percentage with its label; `contrastNeedsChords` when the score is null.
  4. Target's current chords with a `ListenButton`.
  5. One `<article>` per `suggestFor(target, analysis.key, compareFirstChord)` item: heading from `tr.theory.kinds` (`parallelColor` → Minor/Major variant by key mode), chord chips via `ChordFitLine` (fit against `analysis.key`), contrast score vs compare if applied, `ListenButton`, `Uygula` → `applySuggestion(…, saveField)`; `applied` → `toast(tr.theory.applied)` + `router.refresh()`; `conflict` → `toast(tr.theory.applyConflict)` + `router.refresh()`; otherwise `toast(tr.errors.generic)`. Empty list → `noSuggestions`.
  Renders nothing when the song has no sections.

- [ ] **Step 5: Page layout** — in `page.tsx` wrap `SectionTable` and `HarmonyAssistant` in `lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6`; the aside is `lg:sticky lg:top-4 self-start`; below `lg` it comes after the table.

- [ ] **Step 6: Run** `npx playwright test e2e/theory.spec.ts` → PASS; then the full e2e suite `npm run test:e2e` → PASS (no regressions in `songs`/`live`/`recordings`).

- [ ] **Step 7: Verify** `npx tsc --noEmit`, `npm run lint`, `npm test`, `npx supabase test db` all clean; check the panel at 375 px width in the dev server (no horizontal scroll, buttons ≥ 44 px).

- [ ] **Step 8: Commit** — `git commit -m "feat: harmony assistant panel"`

---

## After all tasks

- Final whole-branch review (one reviewer, most capable model) against this plan and spec §5/§8.
- Push `plan-4-theory`, open PR #3 with base `plan-3-recordings`.
