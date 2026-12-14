import type { ParsedChord } from '@/lib/theory/chords';
import { MELODY_RANGES, RHYTHM_DENSITIES } from '@/lib/field-rules';

export type MelodyRange = (typeof MELODY_RANGES)[number];
export type RhythmDensity = (typeof RHYTHM_DENSITIES)[number];
export type ContrastInput = { chords: ParsedChord[]; melodyRange: MelodyRange | null; rhythmDensity: RhythmDensity | null };
export type Contrast = {
  /** 0–100, rounded; null when nothing can be compared. */
  score: number | null;
  level: 'low' | 'medium' | 'high' | null;
  /** Each 0–1; null when that input is missing on either side. */
  parts: { chords: number | null; range: number | null; rhythm: number | null };
};

const WEIGHTS = { chords: 0.5, range: 0.25, rhythm: 0.25 } as const;
const id = (c: ParsedChord) => `${c.rootPc}:${c.quality}`;

function chordPart(a: ParsedChord[], b: ParsedChord[]): number | null {
  if (a.length === 0 || b.length === 0) return null;
  const sa = new Set(a.map(id));
  const sb = new Set(b.map(id));
  const shared = [...sa].filter((x) => sb.has(x)).length;
  const jaccard = shared / new Set([...sa, ...sb]).size;
  return 0.75 * (1 - jaccard) + 0.25 * (id(a[0]) !== id(b[0]) ? 1 : 0);
}

function tagPart<T extends string>(all: readonly T[], a: T | null, b: T | null): number | null {
  if (a === null || b === null) return null;
  return Math.abs(all.indexOf(a) - all.indexOf(b)) / (all.length - 1);
}

/** Verse ↔ chorus contrast from chord difference plus the melody range and rhythm density labels. */
export function contrastScore(a: ContrastInput, b: ContrastInput): Contrast {
  const parts = {
    chords: chordPart(a.chords, b.chords),
    range: tagPart(MELODY_RANGES, a.melodyRange, b.melodyRange),
    rhythm: tagPart(RHYTHM_DENSITIES, a.rhythmDensity, b.rhythmDensity),
  };
  let sum = 0;
  let weight = 0;
  for (const k of ['chords', 'range', 'rhythm'] as const) {
    const p = parts[k];
    if (p === null) continue;
    sum += WEIGHTS[k] * p;
    weight += WEIGHTS[k];
  }
  if (weight === 0) return { score: null, level: null, parts };
  const score = Math.round((100 * sum) / weight);
  return { score, level: score < 35 ? 'low' : score <= 65 ? 'medium' : 'high', parts };
}
