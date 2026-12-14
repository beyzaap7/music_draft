import { parseChord, parseChordText, toTimeline, hasBars, knownChords } from '@/lib/theory/chords';

it('parses symbols with slash bass and extensions', () => {
  const c = parseChord('Am7/G')!;
  expect([c.root, c.rootPc, c.quality, c.bassPc]).toEqual(['A', 9, 'minor', 7]);
  expect([...c.tones].sort((a, b) => a - b)).toEqual([0, 4, 7, 9]);
  expect(parseChord('Bbmaj7')!.quality).toBe('major');
  expect(parseChord('F#m')!.rootPc).toBe(6);
  expect(parseChord('Bdim')!.quality).toBe('diminished');
  expect(parseChord('Asus4')!.quality).toBe('other');
  expect(parseChord('B♭')!.root).toBe('Bb');
  expect(parseChord('C')!.bassPc).toBeNull();
  expect(parseChord('H7')).toBeNull();
  expect(parseChord('am')).toBeNull();
});

it('tokenizes messy text and marks unknowns', () => {
  const t = parseChordText('Am-F-C-G  (x2)\nH7, am');
  expect(t.map((x) => x.raw)).toEqual(['Am', 'F', 'C', 'G', 'H7', 'am']);
  expect(t.map((x) => x.chord === null)).toEqual([false, false, false, false, true, true]);
  expect(parseChordText('')).toEqual([]);
  expect(knownChords(t).map((c) => c.symbol)).toEqual(['Am', 'F', 'C', 'G']);
});

it('records bars', () => {
  expect(parseChordText('Am F | C G').map((x) => x.bar)).toEqual([0, 0, 1, 1]);
  expect(parseChordText('Am F').map((x) => x.bar)).toEqual([null, null]);
  expect(hasBars('Am F |')).toBe(true);
  expect(hasBars('Am F')).toBe(false);
});

it('builds a timeline', () => {
  expect(toTimeline('Am F ?? C', 2).map((x) => [x.chord.symbol, x.beats])).toEqual([
    ['Am', 8],
    ['F', 8],
    ['C', 8],
  ]);
  expect(toTimeline('Am F | C', 3).map((x) => x.beats)).toEqual([2, 2, 4]);
});
