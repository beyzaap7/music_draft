import { parseChord } from '@/lib/theory/chords';
import { chordFit, estimateKey, keyLabel, parseKey } from '@/lib/theory/keys';

const chords = (s: string) => s.split(' ').map((x) => parseChord(x)!);

it('parses key spellings', () => {
  expect(keyLabel(parseKey('Am')!)).toBe('Am');
  expect(keyLabel(parseKey('a minör')!)).toBe('Am');
  expect(keyLabel(parseKey('F#m')!)).toBe('F#m');
  expect(keyLabel(parseKey('Bb major')!)).toBe('Bb');
  expect(keyLabel(parseKey('B minor')!)).toBe('Bm');
  expect(keyLabel(parseKey('bm')!)).toBe('Bm');
  expect(keyLabel(parseKey('C')!)).toBe('C');
  expect(keyLabel(parseKey('E♭ M')!)).toBe('Eb');
  expect(parseKey('Bb')!.tonicPc).toBe(10);
  for (const bad of ['La', 'X', 'A dorian', '', '  ', null]) expect(parseKey(bad)).toBeNull();
});

it('labels fit and roman numerals', () => {
  const am = parseKey('Am')!;
  const fit = (s: string) => chordFit(parseChord(s)!, am);
  expect(fit('F')).toEqual({ fit: 'diatonic', roman: 'VI' });
  expect(fit('Am')).toEqual({ fit: 'diatonic', roman: 'i' });
  expect(fit('E')).toEqual({ fit: 'dominant', roman: 'V' });
  expect(fit('E7')).toEqual({ fit: 'dominant', roman: 'V' });
  expect(fit('G#dim')).toEqual({ fit: 'dominant', roman: 'vii°' });
  expect(fit('D')).toEqual({ fit: 'borrowed', roman: 'IV' });
  expect(fit('Bb')).toEqual({ fit: 'foreign', roman: 'bII' });
  expect(chordFit(parseChord('Bb')!, parseKey('C')!)).toEqual({ fit: 'borrowed', roman: 'bVII' });
  expect(chordFit(parseChord('Am7/G')!, parseKey('C')!).fit).toBe('diatonic');
  expect(chordFit(parseChord('Bdim')!, parseKey('C')!).roman).toBe('vii°');
});

it('estimates only when sure', () => {
  expect(estimateKey(chords('Am F C G'))).toMatchObject({ key: { tonic: 'A', mode: 'minor' }, confident: true });
  expect(estimateKey(chords('C G Am F'))).toMatchObject({ key: { tonic: 'C', mode: 'major' }, confident: true });
  expect(estimateKey(chords('Am Dm E Am'))).toMatchObject({ key: { tonic: 'A', mode: 'minor' }, confident: true });
  expect(estimateKey(chords('F C G'))!.confident).toBe(false); // C vs Am tie
  expect(estimateKey(chords('Am E Am E'))!.confident).toBe(false); // 2 distinct
  expect(estimateKey(chords('C F# Bb E'))!.confident).toBe(false);
  expect(estimateKey([])).toBeNull();
});

it('spells raised degrees in minor keys distinctly', () => {
  const am = parseKey('Am')!;
  const r = (s: string) => chordFit(parseChord(s)!, am).roman;
  expect([r('C'), r('C#')]).toEqual(['III', '#III']);
  expect([r('F'), r('F#m')]).toEqual(['VI', '#vi']);
  expect([r('G'), r('G#')]).toEqual(['VII', '#VII']);
  expect(r('G#dim')).toBe('vii°');
  expect(r('Bb')).toBe('bII');
  expect(r('D#dim')).toBe('#iv°');
});
