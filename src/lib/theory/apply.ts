import type { ApplyChordsInput, ApplyChordsResult } from '@/features/songs/actions';
import type { Suggestion } from '@/lib/theory/suggest';

export type ApplyResult = 'applied' | 'conflict' | 'gone' | 'error';

/**
 * Writes a suggestion's chords and bars per chord in one compare-and-set against the section as the
 * user saw it. A concurrent change to either field leaves both untouched.
 */
export async function applySuggestion(
  section: { id: string; chords: string; barsPerChord: number },
  s: Suggestion,
  save: (input: ApplyChordsInput) => Promise<ApplyChordsResult>,
): Promise<ApplyResult> {
  try {
    const res = await save({
      id: section.id,
      expectedChords: section.chords,
      expectedBars: section.barsPerChord,
      chords: s.chordsText,
      bars: s.barsPerChord,
    });
    return res === 'saved' ? 'applied' : res;
  } catch {
    return 'error';
  }
}
