import { playEvents, type AudioCtxLike } from '@/lib/audio/chord-player';

type Fake = AudioCtxLike & { closed: boolean; resumed: boolean; oscillators: number };
function fakeCtx(): Fake {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
  const ctx = {
    closed: false,
    resumed: false,
    oscillators: 0,
    currentTime: 0,
    destination: {},
    createOscillator: () => {
      ctx.oscillators++;
      return { type: 'sine', frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    },
    createGain: () => ({ gain: param(), connect: vi.fn() }),
    resume: () => {
      ctx.resumed = true;
      return Promise.resolve();
    },
    close: () => {
      ctx.closed = true;
      return Promise.resolve();
    },
  };
  return ctx as unknown as Fake;
}

it('creates one oscillator per note', () => {
  const a = fakeCtx();
  playEvents([{ midi: 60, start: 0, duration: 1 }, { midi: 64, start: 0, duration: 1 }], () => a).stop();
  expect(a.oscillators).toBe(2);
});

it('stops the previous playback when a new one starts', () => {
  const a = fakeCtx();
  const b = fakeCtx();
  playEvents([{ midi: 60, start: 0, duration: 1 }], () => a);
  const p = playEvents([{ midi: 62, start: 0, duration: 1 }], () => b);
  expect(a.closed).toBe(true);
  expect(b.closed).toBe(false);
  p.stop();
});

it('stop() resolves done and closes the context', async () => {
  const a = fakeCtx();
  const p = playEvents([{ midi: 60, start: 0, duration: 10 }], () => a);
  p.stop();
  await expect(p.done).resolves.toBeUndefined();
  expect(a.closed).toBe(true);
});

it('resolves done when the last note ends', async () => {
  vi.useFakeTimers();
  const a = fakeCtx();
  const p = playEvents([{ midi: 60, start: 0, duration: 1 }], () => a);
  vi.advanceTimersByTime(2000);
  await expect(p.done).resolves.toBeUndefined();
  vi.useRealTimers();
});

it('resumes the context right away (iOS starts it suspended)', () => {
  const a = fakeCtx();
  playEvents([{ midi: 60, start: 0, duration: 1 }], () => a).stop();
  expect(a.resumed).toBe(true);
});

it('claims the iOS playback session while playing, but never from a recording', () => {
  const audioSession = { type: 'auto' };
  vi.stubGlobal('navigator', { audioSession });
  const play = () => playEvents([{ midi: 60, start: 0, duration: 1 }], fakeCtx);
  const p = play();
  expect(audioSession.type).toBe('playback');
  p.stop();
  expect(audioSession.type).toBe('auto');
  audioSession.type = 'play-and-record';
  play().stop();
  expect(audioSession.type).toBe('play-and-record');
  vi.unstubAllGlobals();
});

it('throws when no audio is available', () => {
  expect(() => playEvents([])).toThrow('audio_unavailable');
});
