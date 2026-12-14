import { validateField } from '@/lib/field-rules';

test('bpm parses integers in range', () => {
  expect(validateField('songs', 'bpm', '120')).toEqual({ ok: true, value: 120 });
  expect(validateField('songs', 'bpm', '19').ok).toBe(false);
  expect(validateField('songs', 'bpm', '301').ok).toBe(false);
  expect(validateField('songs', 'bpm', 'abc').ok).toBe(false);
  expect(validateField('songs', 'bpm', '12.5').ok).toBe(false);
  expect(validateField('songs', 'bpm', '')).toEqual({ ok: true, value: null });
});

test('status accepts only idea, demo, ready', () => {
  expect(validateField('songs', 'status', 'ready')).toEqual({ ok: true, value: 'ready' });
  expect(validateField('songs', 'status', 'done').ok).toBe(false);
});

test('fields outside the allowlist are rejected', () => {
  expect(validateField('songs', 'deleted_at', 'x').ok).toBe(false);
  expect(validateField('sections', 'team_id', 'x').ok).toBe(false);
  expect(validateField('lyric_ideas', 'is_selected', 'true').ok).toBe(false);
});

test('title is trimmed and required, at most 80 chars', () => {
  expect(validateField('songs', 'title', '  Gece Treni ')).toEqual({ ok: true, value: 'Gece Treni' });
  expect(validateField('songs', 'title', '   ').ok).toBe(false);
  expect(validateField('songs', 'title', 'a'.repeat(81)).ok).toBe(false);
});

test('empty key and label become null', () => {
  expect(validateField('songs', 'key', ' ')).toEqual({ ok: true, value: null });
  expect(validateField('songs', 'key', ' Am ')).toEqual({ ok: true, value: 'Am' });
  expect(validateField('songs', 'key', 'a'.repeat(13)).ok).toBe(false);
  expect(validateField('sections', 'label', '')).toEqual({ ok: true, value: null });
  expect(validateField('sections', 'label', 'a'.repeat(41)).ok).toBe(false);
});

test('chords are kept verbatim up to 500 chars', () => {
  expect(validateField('sections', 'chords', 'Am7/G  Bbmaj7 F#m')).toEqual({ ok: true, value: 'Am7/G  Bbmaj7 F#m' });
  expect(validateField('sections', 'chords', 'a'.repeat(501)).ok).toBe(false);
});

test('section kind and bars per chord', () => {
  expect(validateField('sections', 'kind', 'pre_chorus')).toEqual({ ok: true, value: 'pre_chorus' });
  expect(validateField('sections', 'kind', 'solo').ok).toBe(false);
  expect(validateField('sections', 'bars_per_chord', '2')).toEqual({ ok: true, value: 2 });
  expect(validateField('sections', 'bars_per_chord', '9').ok).toBe(false);
});

test('lyric body must not be blank, at most 4000 chars', () => {
  expect(validateField('lyric_ideas', 'body', '   ').ok).toBe(false);
  expect(validateField('lyric_ideas', 'body', 'a'.repeat(4001)).ok).toBe(false);
  expect(validateField('lyric_ideas', 'body', 'satır 1\nsatır 2')).toEqual({ ok: true, value: 'satır 1\nsatır 2' });
});

test('accepts optional section tags', () => {
  expect(validateField('sections', 'melody_range', 'wide')).toEqual({ ok: true, value: 'wide' });
  expect(validateField('sections', 'melody_range', '')).toEqual({ ok: true, value: null });
  expect(validateField('sections', 'rhythm_density', 'dense')).toEqual({ ok: true, value: 'dense' });
  expect(validateField('sections', 'rhythm_density', 'fast').ok).toBe(false);
});
