import type { SaveFieldInput, SaveFieldResult } from '@/features/songs/actions';
import type { Suggestion } from '@/lib/theory/suggest';

export type ApplyResult = 'applied' | 'conflict' | 'gone' | 'error';

const outcome = (r: SaveFieldResult): ApplyResult | null =>
  r.status === 'saved' ? null : r.status === 'conflict' ? 'conflict' : r.status === 'gone' ? 'gone' : 'error';

/**
 * Writes a suggestion with compare-and-set: chords first, then bars per chord only if the chords
 * were saved and the bars differ. A concurrent edit stops it without overwriting anything.
 */
export async function applySuggestion(
  section: { id: string; chords: string; barsPerChord: number },
  s: Suggestion,
  save: (input: SaveFieldInput) => Promise<SaveFieldResult>,
): Promise<ApplyResult> {
  try {
    const chords = await save({ table: 'sections', id: section.id, field: 'chords', expected: section.chords, next: s.chordsText });
    const stop = outcome(chords);
    if (stop) return stop;
    if (s.barsPerChord === section.barsPerChord) return 'applied';
    const bars = await save({
      table: 'sections',
      id: section.id,
      field: 'bars_per_chord',
      expected: String(section.barsPerChord),
      next: String(s.barsPerChord),
    });
    return outcome(bars) ?? 'applied';
  } catch {
    return 'error';
  }
}
