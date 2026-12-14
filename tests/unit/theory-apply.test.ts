import { applySuggestion } from '@/lib/theory/apply';
import type { Suggestion } from '@/lib/theory/suggest';

const s = { kind: 'fasterChange', chordsText: 'C F G', barsPerChord: 1, chords: [] } as Suggestion;
const section = { id: 's1', chords: 'C F G', barsPerChord: 2 };

it('writes chords and bars in one compare-and-set', async () => {
  const save = vi.fn().mockResolvedValue('saved');
  expect(await applySuggestion(section, s, save)).toBe('applied');
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith({ id: 's1', expectedChords: 'C F G', expectedBars: 2, chords: 'C F G', bars: 1 });
});

it('reports a conflict without a second write', async () => {
  const save = vi.fn().mockResolvedValue('conflict');
  expect(await applySuggestion(section, s, save)).toBe('conflict');
  expect(save).toHaveBeenCalledTimes(1);
});

it('maps other failures', async () => {
  expect(await applySuggestion(section, s, vi.fn().mockResolvedValue('gone'))).toBe('gone');
  expect(await applySuggestion(section, s, vi.fn().mockResolvedValue('error'))).toBe('error');
  expect(await applySuggestion(section, s, vi.fn().mockRejectedValue(new Error('net')))).toBe('error');
});
