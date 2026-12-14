import { analyzeSong, defaultPair, estimateNote, type SectionInput } from '@/lib/theory/analyze';

const sec = (id: string, kind: string, chords: string): SectionInput => ({
  id,
  name: id,
  kind,
  chords,
  barsPerChord: 1,
  melodyRange: null,
  rhythmDensity: null,
});

it('uses the user key and marks fit', () => {
  const a = analyzeSong('Am', [sec('v', 'verse', 'Am F E ??')]);
  expect(a.tokens.v.map((t) => t.fit)).toEqual(['diatonic', 'diatonic', 'dominant', 'unknown']);
  expect(a.tokens.v[2].roman).toBe('V');
  expect(a.tokens.v[3].roman).toBeNull();
  expect(a).toMatchObject({ userKeyInvalid: false, key: { tonic: 'A', mode: 'minor' } });
});

it('never invents a key', () => {
  const bad = analyzeSong('La', [sec('v', 'verse', 'F C G')]);
  expect(bad).toMatchObject({ userKeyInvalid: true, key: null, estimate: { confident: false } });
  expect(bad.tokens.v.map((t) => t.fit)).toEqual([null, null, null]);
  expect(analyzeSong(null, [sec('v', 'verse', 'Am F C G')]).key).toMatchObject({ tonic: 'A', mode: 'minor' });
  expect(analyzeSong('', []).estimate).toBeNull();
  expect(analyzeSong('  ', []).userKeyInvalid).toBe(false);
});

it('estimates from all sections in order', () => {
  const a = analyzeSong(null, [sec('v', 'verse', 'Am F'), sec('c', 'chorus', 'C G')]);
  expect(a.estimate).toMatchObject({ key: { tonic: 'A', mode: 'minor' }, confident: true });
});

it('picks chorus as target and verse to compare', () => {
  expect(defaultPair([sec('v', 'verse', ''), sec('c', 'chorus', '')])).toEqual({ targetId: 'c', compareId: 'v' });
  expect(defaultPair([sec('v', 'verse', ''), sec('v2', 'verse', '')])).toEqual({ targetId: 'v', compareId: null });
  expect(defaultPair([sec('v', 'verse', '')])).toEqual({ targetId: 'v', compareId: null });
  expect(defaultPair([sec('b', 'bridge', ''), sec('o', 'outro', '')])).toEqual({ targetId: 'b', compareId: null });
  expect(defaultPair([])).toEqual({ targetId: null, compareId: null });
});

it('describes the estimate relative to the user key, ignoring enharmonic spelling', () => {
  expect(estimateNote(analyzeSong('C#', [sec('v', 'verse', 'C# F# G# C#')]))).toBeNull();
  expect(estimateNote(analyzeSong('Am', [sec('v', 'verse', 'Am F C G')]))).toBeNull();
  expect(estimateNote(analyzeSong('C', [sec('v', 'verse', 'Am Dm E Am')]))).toMatchObject({ kind: 'differs', label: 'Am' });
  expect(estimateNote(analyzeSong(null, [sec('v', 'verse', 'Am F C G')]))).toMatchObject({ kind: 'estimate', label: 'Am' });
  expect(estimateNote(analyzeSong(null, [sec('v', 'verse', 'F C G')]))).toMatchObject({ kind: 'unsure' });
  expect(estimateNote(analyzeSong(null, []))).toBeNull();
});
