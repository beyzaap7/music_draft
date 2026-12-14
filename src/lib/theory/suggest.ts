import { hasBars, parseChord, parseChordText, REPEAT_MARKER, type ParsedChord } from '@/lib/theory/chords';
import type { MusicKey } from '@/lib/theory/keys';

export type SuggestionKind = 'startElsewhere' | 'parallelColor' | 'fasterChange';
export type Suggestion = { kind: SuggestionKind; chordsText: string; barsPerChord: number; chords: ParsedChord[] };

type Target = { chordsText: string; barsPerChord: number };
const id = (c: ParsedChord) => `${c.rootPc}:${c.quality}`;
const joinBars = (bars: ParsedChord[][]) => bars.map((b) => b.map((c) => c.symbol).join(' ')).join(' | ');

/**
 * Suggestions are rebuilt from the parsed chords, so applying one would drop anything the parser
 * does not keep: unknown symbols, repeat markers, empty bars. Such text gets no suggestions.
 */
export function canSuggestFrom(text: string): boolean {
  if (parseChordText(text).some((t) => !t.chord)) return false;
  if (text.split(/[\s,|]+/).some((w) => REPEAT_MARKER.test(w))) return false;
  const groups = text.split('|').map((g) => g.trim() !== '');
  const first = groups.indexOf(true);
  const last = groups.lastIndexOf(true);
  return first === -1 || groups.slice(first, last + 1).every(Boolean);
}

/** Up to three progressions for the target section: another first chord, parallel colour, faster change. */
export function suggestFor(target: Target, key: MusicKey | null, compareFirst: ParsedChord | null): Suggestion[] {
  if (!canSuggestFrom(target.chordsText)) return [];
  const tokens = parseChordText(target.chordsText);
  const known = tokens.filter((t) => t.chord);
  if (known.length < 2) return [];
  const chords = known.map((t) => t.chord!);
  const bars = hasBars(target.chordsText);
  const out: Suggestion[] = [];

  if (!bars) {
    const k = chords.findIndex((c, i) => i > 0 && id(c) !== id(chords[0]) && (!compareFirst || id(c) !== id(compareFirst)));
    if (k > 0) {
      const rotated = [...chords.slice(k), ...chords.slice(0, k)];
      out.push({ kind: 'startElsewhere', chordsText: joinBars([rotated]), barsPerChord: target.barsPerChord, chords: rotated });
    }
  }

  if (key) {
    let changed = false;
    const recolor = (c: ParsedChord): ParsedChord => {
      const interval = (c.rootPc - key.tonicPc + 12) % 12;
      let next: string | null = null;
      if (key.mode === 'minor' && interval === 0 && c.quality === 'minor') next = c.root;
      if (key.mode === 'major' && interval === 5 && c.quality === 'major') next = `${c.root}m`;
      const parsed = next ? parseChord(next) : null;
      if (!parsed) return c;
      changed = true;
      return parsed;
    };
    const groups = new Map<number, ParsedChord[]>();
    known.forEach((t, i) => {
      const g = bars ? t.bar! : 0;
      groups.set(g, [...(groups.get(g) ?? []), recolor(chords[i])]);
    });
    const recolored = [...groups.values()];
    if (changed) out.push({ kind: 'parallelColor', chordsText: joinBars(recolored), barsPerChord: target.barsPerChord, chords: recolored.flat() });
  }

  if (!bars) {
    if (target.barsPerChord >= 2) {
      out.push({ kind: 'fasterChange', chordsText: joinBars([chords]), barsPerChord: Math.floor(target.barsPerChord / 2), chords });
    } else if (chords.length >= 3) {
      const pairs: ParsedChord[][] = [];
      for (let i = 0; i < chords.length; i += 2) pairs.push(chords.slice(i, i + 2));
      out.push({ kind: 'fasterChange', chordsText: joinBars(pairs), barsPerChord: 1, chords });
    }
  }
  return out;
}
