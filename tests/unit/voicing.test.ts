import { toTimeline } from '@/lib/theory/chords';
import { scheduleChords } from '@/lib/audio/voicing';

it('schedules bass + close voicing at the song tempo', () => {
  const ev = scheduleChords(toTimeline('Am C/G', 1), 120);
  expect(ev.filter((e) => e.start === 0).map((e) => e.midi)).toEqual([45, 57, 60, 64]); // A2, A3 C4 E4
  expect(ev.filter((e) => e.start === 2).map((e) => e.midi)).toEqual([43, 60, 64, 67]); // G2 bass, C4 E4 G4
  expect(ev.every((e) => e.duration === 2)).toBe(true);
});

it('defaults and clamps tempo', () => {
  expect(scheduleChords(toTimeline('C', 1), null)[0].duration).toBeCloseTo((4 * 60) / 90);
  expect(scheduleChords(toTimeline('C', 1), 1000)[0].duration).toBeCloseTo(1);
});

it('plays at most 32 chords', () => {
  const ev = scheduleChords(toTimeline(Array(40).fill('C').join(' '), 1), 120);
  expect(Math.max(...ev.map((e) => e.start))).toBe(31 * 2);
});
