import { Chord, Note } from 'tonal';

export type Quality = 'major' | 'minor' | 'diminished' | 'augmented' | 'other';
export type ParsedChord = {
  /** As typed, e.g. 'Am7/G'. */
  symbol: string;
  /** Pitch class as typed, normalized ♯→#, ♭→b: 'A', 'Bb', 'F#'. */
  root: string;
  /** Chroma 0–11. */
  rootPc: number;
  quality: Quality;
  /** Chroma of the chord tones, unique. */
  tones: number[];
  /** Slash bass chroma, null if none. */
  bassPc: number | null;
};
/** chord null = unknown symbol (marked, excluded from every calculation). */
export type ChordToken = { raw: string; bar: number | null; chord: ParsedChord | null };
export type TimedChord = { chord: ParsedChord; beats: number };

const QUALITIES: Record<string, Quality> = { Major: 'major', Minor: 'minor', Diminished: 'diminished', Augmented: 'augmented' };
/** Repeat markers like 'x2' or '(x2)': neither chord nor unknown. */
export const REPEAT_MARKER = /^\(?[x×]\d+\)?$/i;

const normalize = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b');

/** One chord symbol via tonal; null when it does not parse. Roots must be upper-case A–G. */
export function parseChord(symbol: string): ParsedChord | null {
  const text = normalize(symbol.trim());
  if (!/^[A-G]/.test(text)) return null;
  const c = Chord.get(text);
  if (c.empty || !c.tonic) return null;
  const rootPc = Note.chroma(c.tonic);
  if (rootPc === undefined || Number.isNaN(rootPc)) return null;
  const tones = [...new Set(c.notes.map((n) => Note.chroma(n)).filter((n): n is number => typeof n === 'number' && !Number.isNaN(n)))];
  const bassPc = c.bass ? Note.chroma(c.bass) : undefined;
  return {
    symbol: symbol.trim(),
    root: c.tonic,
    rootPc,
    quality: QUALITIES[c.quality] ?? 'other',
    tones,
    bassPc: bassPc === undefined || Number.isNaN(bassPc) ? null : bassPc,
  };
}

export const hasBars = (text: string) => text.includes('|');

/** Splits free chord text into tokens; separators are whitespace, ',' and '|' ('|' also starts a bar). */
export function parseChordText(text: string): ChordToken[] {
  const withBars = hasBars(text);
  const tokens: ChordToken[] = [];
  text.split('|').forEach((group, i) => {
    const bar = withBars ? i : null;
    for (const word of group.split(/[\s,]+/)) {
      if (!word || REPEAT_MARKER.test(word)) continue;
      const chord = parseChord(word);
      if (chord || !word.includes('-')) {
        tokens.push({ raw: word, bar, chord });
        continue;
      }
      for (const part of word.split('-')) if (part) tokens.push({ raw: part, bar, chord: parseChord(part) });
    }
  });
  return tokens;
}

export const knownChords = (tokens: ChordToken[]): ParsedChord[] => tokens.flatMap((t) => (t.chord ? [t.chord] : []));

/**
 * Durations of the known chords. Without bars each chord lasts barsPerChord bars; with bars each
 * non-empty bar lasts one bar, split evenly among its known chords.
 */
export function toTimeline(text: string, barsPerChord: number, beatsPerBar = 4): TimedChord[] {
  const tokens = parseChordText(text);
  if (!hasBars(text)) return knownChords(tokens).map((chord) => ({ chord, beats: barsPerChord * beatsPerBar }));
  const bars = new Map<number, ParsedChord[]>();
  for (const t of tokens) if (t.chord) bars.set(t.bar!, [...(bars.get(t.bar!) ?? []), t.chord]);
  return [...bars.values()].flatMap((chords) => chords.map((chord) => ({ chord, beats: beatsPerBar / chords.length })));
}
