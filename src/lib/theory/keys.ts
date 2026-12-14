import { Note } from 'tonal';
import type { ParsedChord } from '@/lib/theory/chords';

export type Mode = 'major' | 'minor';
export type MusicKey = { tonic: string; tonicPc: number; mode: Mode };
export type Fit = 'diatonic' | 'dominant' | 'borrowed' | 'foreign';
export type KeyEstimate = { key: MusicKey; confident: boolean };

const MAJOR_WORDS = new Set(['', 'maj', 'major', 'majör', 'dur']);
const MINOR_WORDS = new Set(['-', 'min', 'minor', 'minör', 'moll']);

const SCALES: Record<Mode, number[]> = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
/** Numerals for roots outside the key's scale, relative to that mode's own degrees. */
const OFF_SCALE: Record<Mode, Record<number, string>> = {
  major: { 1: 'bII', 3: 'bIII', 6: '#IV', 8: 'bVI', 10: 'bVII' },
  minor: { 1: 'bII', 4: '#III', 6: '#IV', 9: '#VI', 11: '#VII' },
};

const MAJOR_TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_TONICS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

function makeKey(tonic: string, mode: Mode): MusicKey {
  return { tonic, tonicPc: Note.chroma(tonic) as number, mode };
}

/** User-typed key ('Am', 'a minör', 'Bb major', 'F#m'); null when it cannot be read. */
export function parseKey(text: string | null): MusicKey | null {
  const m = /^\s*([A-Ga-g])\s*(#|♯|b|♭)?\s*(.*?)\s*$/.exec(text ?? '');
  if (!m) return null;
  const tonic = m[1].toUpperCase() + (m[2] ? m[2].replace('♯', '#').replace('♭', 'b') : '');
  const rest = m[3];
  let mode: Mode | null = null;
  if (rest === 'M') mode = 'major';
  else if (rest === 'm') mode = 'minor';
  else if (MAJOR_WORDS.has(rest.toLowerCase())) mode = 'major';
  else if (MINOR_WORDS.has(rest.toLowerCase())) mode = 'minor';
  return mode ? makeKey(tonic, mode) : null;
}

export const keyLabel = (k: MusicKey) => k.tonic + (k.mode === 'minor' ? 'm' : '');

const rel = (pc: number, key: MusicKey) => (pc - key.tonicPc + 12) % 12;
const pitchSet = (c: ParsedChord) => (c.bassPc === null ? c.tones : [...new Set([...c.tones, c.bassPc])]);
const within = (c: ParsedChord, key: MusicKey, scale: number[]) => pitchSet(c).every((pc) => scale.includes(rel(pc, key)));

function roman(c: ParsedChord, key: MusicKey): string {
  const interval = rel(c.rootPc, key);
  const degree = SCALES[key.mode].indexOf(interval);
  let r = degree >= 0 ? NUMERALS[degree] : OFF_SCALE[key.mode][interval];
  // The leading-tone diminished chord in minor is conventionally plain vii°.
  if (key.mode === 'minor' && interval === 11 && c.quality === 'diminished') r = 'VII';
  if (c.quality === 'minor' || c.quality === 'diminished') r = r.replace(/[IV]+/, (s) => s.toLowerCase());
  if (c.quality === 'diminished') r += '°';
  if (c.quality === 'augmented') r += '+';
  return r;
}

/** How a chord fits a key, plus its roman numeral. */
export function chordFit(chord: ParsedChord, key: MusicKey): { fit: Fit; roman: string } {
  let fit: Fit;
  if (within(chord, key, SCALES[key.mode])) fit = 'diatonic';
  else if (key.mode === 'minor' && within(chord, key, HARMONIC_MINOR) && [7, 11].includes(rel(chord.rootPc, key))) fit = 'dominant';
  else if (within(chord, key, SCALES[key.mode === 'major' ? 'minor' : 'major'])) fit = 'borrowed';
  else fit = 'foreign';
  return { fit, roman: roman(chord, key) };
}

const WEIGHT: Record<Fit, number> = { diatonic: 2, dominant: 2, borrowed: 0.5, foreign: 0 };
const isTonicChord = (c: ParsedChord, k: MusicKey) => c.rootPc === k.tonicPc && c.quality === k.mode;

/** Best-scoring key for the chords; confident only with ≥ 3 distinct chords and a clear winner. */
export function estimateKey(chords: ParsedChord[]): KeyEstimate | null {
  if (chords.length === 0) return null;
  const candidates = [...MAJOR_TONICS.map((t) => makeKey(t, 'major')), ...MINOR_TONICS.map((t) => makeKey(t, 'minor'))];
  const scored = candidates.map((key) => {
    let score = chords.reduce((sum, c) => sum + WEIGHT[chordFit(c, key).fit], 0);
    if (isTonicChord(chords[0], key)) score += 1.5;
    if (isTonicChord(chords[chords.length - 1], key)) score += 1.5;
    return { key, score };
  });
  let best = scored[0];
  for (const s of scored) if (s.score > best.score) best = s;
  const second = Math.max(...scored.filter((s) => s !== best).map((s) => s.score));
  const distinct = new Set(chords.map((c) => `${c.rootPc}:${c.quality}`)).size;
  const confident = distinct >= 3 && best.score / (2 * chords.length + 3) >= 0.6 && best.score - second >= 1;
  return { key: best.key, confident };
}
