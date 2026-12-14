import { knownChords, parseChordText } from '@/lib/theory/chords';
import { contrastScore, type MelodyRange, type RhythmDensity } from '@/lib/theory/contrast';

const inp = (s: string, r: MelodyRange | null = null, d: RhythmDensity | null = null) => ({
  chords: knownChords(parseChordText(s)),
  melodyRange: r,
  rhythmDensity: d,
});

it('is zero for identical sections', () => {
  expect(contrastScore(inp('Am F C G', 'narrow', 'sparse'), inp('Am F C G', 'narrow', 'sparse'))).toMatchObject({ score: 0, level: 'low' });
});

it('weighs chords, range and rhythm', () => {
  expect(contrastScore(inp('Am F C G', 'narrow', 'sparse'), inp('C G Am F', 'wide', 'dense'))).toMatchObject({
    score: 63,
    level: 'medium',
    parts: { chords: 0.25, range: 1, rhythm: 1 },
  });
});

it('renormalizes when tags are missing', () => {
  expect(contrastScore(inp('Am Dm'), inp('C G'))).toMatchObject({ score: 100, level: 'high', parts: { range: null, rhythm: null } });
  expect(contrastScore(inp(''), inp('C G'))).toMatchObject({ score: null, level: null });
  expect(contrastScore(inp('', 'narrow'), inp('', 'medium'))).toMatchObject({ score: 50, level: 'medium', parts: { chords: null } });
});
