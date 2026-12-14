import { buildPrompt, parseAiReply, type ExplainContext } from '@/lib/ai/prompt';

const ctx: ExplainContext = {
  keyLabel: 'A minör',
  sectionName: 'Verse',
  current: 'Am F C G',
  suggestion: 'C G Am F',
  kind: 'startElsewhere',
  fits: [
    { raw: 'C', fit: 'diatonic', roman: 'III' },
    { raw: 'E7', fit: 'dominant', roman: 'V7' },
  ],
  contrast: 42,
  lyric: 'a'.repeat(700),
  style: 'b'.repeat(80),
};

it('puts the engine output, lyric and style into the user prompt', () => {
  const { system, user } = buildPrompt(ctx);
  expect(user).toContain('A minör');
  expect(user).toContain('Am F C G');
  expect(user).toContain('C G Am F');
  expect(user).toContain('diatonic');
  expect(user).toContain('dominant');
  expect(user).toContain('V7');
  expect(user).toContain('42');
  expect(user).toContain('a'.repeat(600));
  expect(user).not.toContain('a'.repeat(601));
  expect(user).toContain('b'.repeat(60));
  expect(user).not.toContain('b'.repeat(61));
  expect(system).toMatch(/Türkçe/);
  expect(system).toContain('"explanation"');
  expect(system).toContain('"variations"');
  expect(system).toMatch(/yeni akor/i);
});

it('omits missing parts', () => {
  const { user } = buildPrompt({ ...ctx, keyLabel: null, lyric: null, style: null, contrast: null });
  expect(user).not.toContain('null');
});

it('parses a valid reply', () => {
  expect(parseAiReply('{"explanation":"Açıklama","variations":["Bir","İki"]}')).toEqual({
    explanation: 'Açıklama',
    variations: ['Bir', 'İki'],
  });
});

it('parses a fenced reply', () => {
  expect(parseAiReply('```json\n{"explanation":"X","variations":[]}\n```')).toEqual({ explanation: 'X', variations: [] });
});

it('rejects bad replies', () => {
  expect(parseAiReply('not json')).toBeNull();
  expect(parseAiReply('{"variations":["a"]}')).toBeNull();
  expect(parseAiReply('{"explanation":"   "}')).toBeNull();
  expect(parseAiReply('[]')).toBeNull();
});

it('caps lengths and drops non-strings', () => {
  const r = parseAiReply(JSON.stringify({ explanation: 'x'.repeat(900), variations: [1, 'y'.repeat(250), 'b', 'c'] }))!;
  expect(r.explanation).toHaveLength(800);
  expect(r.variations).toEqual(['y'.repeat(200), 'b']);
});

it('keeps markup as plain text', () => {
  expect(parseAiReply('{"explanation":"<script>x</script>"}')!.explanation).toBe('<script>x</script>');
});
