import type { TimedChord } from '@/lib/theory/chords';

/** One note to play; times in seconds. */
export type NoteEvent = { midi: number; start: number; duration: number };
export const DEFAULT_BPM = 90;
const MAX_CHORDS = 32;
const BASS_LOW = 40; // E2
const TONES_LOW = 57; // A3

const lowestFrom = (low: number, pc: number) => low + ((pc - (low % 12) + 12) % 12);

/** Bass note plus a close voicing for each chord, at the song tempo (default 90, clamped 40–240). */
export function scheduleChords(timeline: TimedChord[], bpm: number | null): NoteEvent[] {
  const beat = 60 / Math.min(240, Math.max(40, bpm ?? DEFAULT_BPM));
  const events: NoteEvent[] = [];
  let start = 0;
  for (const { chord, beats } of timeline.slice(0, MAX_CHORDS)) {
    const duration = beats * beat;
    events.push({ midi: lowestFrom(BASS_LOW, chord.bassPc ?? chord.rootPc), start, duration });
    const tones = chord.tones.map((pc) => lowestFrom(TONES_LOW, pc)).sort((a, b) => a - b);
    for (const midi of tones) events.push({ midi, start, duration });
    start += duration;
  }
  return events;
}
