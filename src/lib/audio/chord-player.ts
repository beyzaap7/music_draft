import type { NoteEvent } from '@/lib/audio/voicing';
import { claimAudioSession, releaseAudioSession } from '@/lib/audio/session';

export type AudioCtxLike = Pick<AudioContext, 'currentTime' | 'destination' | 'createOscillator' | 'createGain' | 'close' | 'resume'>;
export type Playback = { stop(): void; done: Promise<void> };

const ATTACK = 0.02;
const RELEASE = 0.1;
// Split over the notes of a chord, so the sum never clips; loud enough for phone speakers.
const PEAK = 0.5;

let current: Playback | null = null;

const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function defaultCtx(): AudioCtxLike {
  if (typeof AudioContext === 'undefined') throw new Error('audio_unavailable');
  return new AudioContext();
}

/** Plays note events with simple triangle voices. Starting a new playback stops the previous one. */
export function playEvents(events: NoteEvent[], makeCtx: () => AudioCtxLike = defaultCtx): Playback {
  current?.stop();
  claimAudioSession('playback');
  let ctx: AudioCtxLike;
  try {
    ctx = makeCtx();
  } catch (e) {
    releaseAudioSession('playback');
    throw e;
  }
  // iOS Safari starts contexts suspended; resume must be called inside the tap that started playback.
  void ctx.resume().catch(() => {});
  const t0 = ctx.currentTime + 0.05;
  const perStart = new Map<number, number>();
  for (const e of events) perStart.set(e.start, (perStart.get(e.start) ?? 0) + 1);

  for (const e of events) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq(e.midi);
    const start = t0 + e.start;
    const end = start + e.duration;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(PEAK / (perStart.get(e.start) ?? 1), start + ATTACK);
    gain.gain.setValueAtTime(PEAK / (perStart.get(e.start) ?? 1), Math.max(start + ATTACK, end - RELEASE));
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(end);
  }

  const total = events.reduce((m, e) => Math.max(m, e.start + e.duration), 0);
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  let stopped = false;
  const playback: Playback = {
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      void ctx.close();
      releaseAudioSession('playback');
      if (current === playback) current = null;
      finish();
    },
    done,
  };
  const timer = setTimeout(() => playback.stop(), (total + 0.2) * 1000);
  current = playback;
  return playback;
}
