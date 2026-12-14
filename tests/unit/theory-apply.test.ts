import { applySuggestion } from '@/lib/theory/apply';
import type { Suggestion } from '@/lib/theory/suggest';

const s = { kind: 'fasterChange', chordsText: 'C F G', barsPerChord: 1, chords: [] } as Suggestion;
const section = { id: 's1', chords: 'C F G', barsPerChord: 2 };

it('stops on a chords conflict and never touches bars', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'conflict', current: 'Dm G', by: 'Deniz' });
  expect(await applySuggestion(section, s, save)).toBe('conflict');
  expect(save).toHaveBeenCalledTimes(1);
});

it('saves chords then bars', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'saved', value: '' });
  expect(await applySuggestion(section, s, save)).toBe('applied');
  expect(save.mock.calls.map((c) => [c[0].table, c[0].id, c[0].field, c[0].expected, c[0].next])).toEqual([
    ['sections', 's1', 'chords', 'C F G', 'C F G'],
    ['sections', 's1', 'bars_per_chord', '2', '1'],
  ]);
});

it('skips bars when unchanged and maps failures', async () => {
  const save = vi.fn().mockResolvedValue({ status: 'saved', value: '' });
  expect(await applySuggestion({ ...section, barsPerChord: 1 }, s, save)).toBe('applied');
  expect(save).toHaveBeenCalledTimes(1);
  expect(await applySuggestion(section, s, vi.fn().mockResolvedValue({ status: 'gone' }))).toBe('gone');
  expect(await applySuggestion(section, s, vi.fn().mockResolvedValue({ status: 'error' }))).toBe('error');
  expect(await applySuggestion(section, s, vi.fn().mockRejectedValue(new Error('net')))).toBe('error');
});
