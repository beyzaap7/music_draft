import { buildPlayQueue, nextPlayable } from '@/lib/recording/play-queue';

const sections = [
  { id: 's1', name: 'Verse', recordings: [{ id: 'r1', url: 'u1', is_selected: true }, { id: 'r0', url: 'u0', is_selected: false }] },
  { id: 's2', name: 'Bridge', recordings: [{ id: 'r2', url: 'u2', is_selected: false }] },
  { id: 's3', name: 'Outro', recordings: [] },
  { id: 's4', name: 'Nakarat', recordings: [{ id: 'r4', url: 'u4', is_selected: true }] },
];

test('one item per section in order; only selected recordings play', () => {
  const q = buildPlayQueue(sections);
  expect(q.map((i) => i.name)).toEqual(['Verse', 'Bridge', 'Outro', 'Nakarat']);
  expect(q[0]).toMatchObject({ sectionId: 's1', url: 'u1', recordingId: 'r1' });
  expect(q[1].url).toBeNull();
  expect(q[2].url).toBeNull();
  expect(q[3].url).toBe('u4');
});

test('nextPlayable skips sections without a selected recording', () => {
  const q = buildPlayQueue(sections);
  expect(nextPlayable(q, 0)).toBe(0);
  expect(nextPlayable(q, 1)).toBe(3);
  expect(nextPlayable(q, 4)).toBe(-1);
});
