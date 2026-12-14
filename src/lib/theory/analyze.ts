import { knownChords, parseChordText } from '@/lib/theory/chords';
import { chordFit, estimateKey, keyLabel, parseKey, type Fit, type KeyEstimate, type MusicKey } from '@/lib/theory/keys';
import type { MelodyRange, RhythmDensity } from '@/lib/theory/contrast';

export type SectionInput = {
  id: string;
  name: string;
  kind: string;
  chords: string;
  barsPerChord: number;
  melodyRange: MelodyRange | null;
  rhythmDensity: RhythmDensity | null;
};
/** fit null = no key to judge against. */
export type TokenView = { raw: string; fit: Fit | 'unknown' | null; roman: string | null };
export type SongAnalysis = {
  userKey: MusicKey | null;
  /** Key text present but unparseable. */
  userKeyInvalid: boolean;
  /** From all sections' chords in position order. */
  estimate: KeyEstimate | null;
  /** The key used for fit: the user's, else a confident estimate, else none. */
  key: MusicKey | null;
  tokens: Record<string, TokenView[]>;
};

/** Key, key estimate and per-chord fit for a song. The user's key always wins; the estimate is a hint. */
export function analyzeSong(keyText: string | null, sections: SectionInput[]): SongAnalysis {
  const userKey = parseKey(keyText);
  const parsed = sections.map((s) => ({ id: s.id, tokens: parseChordText(s.chords) }));
  const estimate = estimateKey(parsed.flatMap((p) => knownChords(p.tokens)));
  const key = userKey ?? (estimate?.confident ? estimate.key : null);
  const tokens: Record<string, TokenView[]> = {};
  for (const p of parsed) {
    tokens[p.id] = p.tokens.map((t) => {
      if (!t.chord) return { raw: t.raw, fit: key ? 'unknown' : null, roman: null };
      if (!key) return { raw: t.raw, fit: null, roman: null };
      const f = chordFit(t.chord, key);
      return { raw: t.raw, fit: f.fit, roman: f.roman };
    });
  }
  return { userKey, userKeyInvalid: !userKey && !!keyText?.trim(), estimate, key, tokens };
}

/** Default assistant pair: target = first chorus (else first section); compare = first verse, or first chorus for a verse. */
export function defaultPair(sections: SectionInput[]): { targetId: string | null; compareId: string | null } {
  const target = sections.find((s) => s.kind === 'chorus') ?? sections[0];
  if (!target) return { targetId: null, compareId: null };
  const wanted = target.kind === 'verse' ? 'chorus' : 'verse';
  const compare = sections.find((s) => s.kind === wanted && s.id !== target.id);
  return { targetId: target.id, compareId: compare?.id ?? null };
}

export type EstimateNote = { kind: 'estimate' | 'differs' | 'unsure'; label: string };

/**
 * What to say about the estimate: unsure → say so; no user key → the estimate; a user key that
 * sounds different (by pitch, not spelling) → the estimate as a hint; otherwise nothing.
 */
export function estimateNote(a: SongAnalysis): EstimateNote | null {
  const { estimate, userKey } = a;
  if (!estimate) return null;
  const label = keyLabel(estimate.key);
  if (!estimate.confident) return { kind: 'unsure', label };
  if (!userKey) return { kind: 'estimate', label };
  const same = userKey.tonicPc === estimate.key.tonicPc && userKey.mode === estimate.key.mode;
  return same ? null : { kind: 'differs', label };
}
