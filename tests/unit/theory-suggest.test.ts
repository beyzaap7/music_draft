import { parseChord } from '@/lib/theory/chords';
import { parseKey } from '@/lib/theory/keys';
import { canSuggestFrom, suggestFor, type Suggestion } from '@/lib/theory/suggest';

const am = parseKey('Am')!;
const texts = (s: Suggestion[]) => s.map((x) => [x.kind, x.chordsText, x.barsPerChord]);

it('offers the three kinds', () => {
  expect(texts(suggestFor({ chordsText: 'Am F C G', barsPerChord: 1 }, am, parseChord('F')))).toEqual([
    ['startElsewhere', 'C G Am F', 1],
    ['parallelColor', 'A F C G', 1],
    ['fasterChange', 'Am F | C G', 1],
  ]);
  expect(texts(suggestFor({ chordsText: 'C F G', barsPerChord: 2 }, parseKey('C')!, null))).toEqual([
    ['startElsewhere', 'F G C', 2],
    ['parallelColor', 'C Fm G', 2],
    ['fasterChange', 'C F G', 1],
  ]);
});

it('keeps bars and skips what does not apply', () => {
  expect(texts(suggestFor({ chordsText: 'Am F | C', barsPerChord: 1 }, am, null))).toEqual([['parallelColor', 'A F | C', 1]]);
  expect(suggestFor({ chordsText: 'Am', barsPerChord: 1 }, am, null)).toEqual([]);
  expect(suggestFor({ chordsText: 'Am F', barsPerChord: 1 }, null, null).map((x) => x.kind)).toEqual(['startElsewhere']);
});

it('carries parsed chords', () => {
  const [first] = suggestFor({ chordsText: 'Am, F C', barsPerChord: 1 }, am, null);
  expect(first.chordsText).toBe('F C Am');
  expect(first.chords.map((c) => c.symbol)).toEqual(['F', 'C', 'Am']);
});

it('offers nothing when applying would lose text it cannot read', () => {
  for (const text of ['Am ?? F C', 'Am7/G F (x2) C', 'Am F H7 C', 'Am | | F C', 'Am N.C. F']) {
    expect(canSuggestFrom(text)).toBe(false);
    expect(suggestFor({ chordsText: text, barsPerChord: 1 }, am, null)).toEqual([]);
  }
  for (const text of ['Am F C G', '| Am F | C G |', 'Am-F-C-G', 'Am,F,C']) expect(canSuggestFrom(text)).toBe(true);
});
