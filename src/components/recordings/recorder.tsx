'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { appendChunk, createTake, finishTake, liveTakes } from '@/lib/recording/local-takes';
import { uploadTake } from '@/lib/recording/upload-take';
import { browserUploadDeps, notifyTakesChanged } from '@/lib/recording/client-upload';
import { formatTime, pickMimeType } from '@/lib/recording/media';
import type { UploadTarget } from '@/components/recordings/file-upload-button';
import type { PlanLimits } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

/** Wall clock for elapsed time (kept outside the component: only called from event handlers). */
const clock = () => Date.now();

type Session = {
  takeId: string;
  recorder: MediaRecorder;
  stream: MediaStream;
  startedAt: number;
  writes: Promise<void>;
  wakeLock: WakeLockSentinel | null;
  tick: ReturnType<typeof setInterval>;
};

/**
 * Records from the microphone. Every second of audio is written to IndexedDB before anything else,
 * so a crash, a closed tab or a failed upload never loses the take.
 */
export function Recorder({ target, limits, onError }: { target: UploadTarget; limits: PlanLimits; onError: (msg: string | null) => void }) {
  const [phase, setPhase] = useState<'idle' | 'recording' | 'uploading'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const session = useRef<Session | null>(null);

  useEffect(
    () => () => {
      // Leaving the page mid-recording: stop; the onstop handler keeps and sends the take.
      if (session.current?.recorder.state === 'recording') session.current.recorder.stop();
    },
    [],
  );

  async function start() {
    onError(null);
    const mime = typeof MediaRecorder === 'undefined' ? null : pickMimeType((t) => MediaRecorder.isTypeSupported(t));
    if (!mime || !navigator.mediaDevices?.getUserMedia) return onError(tr.recordings.unsupportedBrowser);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onError(tr.recordings.micDenied);
    }

    const takeId = await createTake({ ...target, mime, label: null });
    liveTakes.add(takeId);
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const startedAt = clock();
    const s: Session = {
      takeId,
      recorder,
      stream,
      startedAt,
      writes: Promise.resolve(),
      wakeLock: null,
      tick: setInterval(() => {
        const sec = (clock() - startedAt) / 1000;
        setElapsed(sec);
        if (sec >= limits.maxRecordingSec && recorder.state === 'recording') recorder.stop();
      }, 250),
    };
    session.current = s;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) s.writes = s.writes.then(() => appendChunk(takeId, e.data));
    };
    recorder.onstop = () => void finish(s);
    recorder.start(1000);
    setElapsed(0);
    setPhase('recording');
    try {
      s.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Wake Lock unsupported or refused: the on-screen warning remains.
    }
  }

  async function finish(s: Session) {
    clearInterval(s.tick);
    s.stream.getTracks().forEach((t) => t.stop());
    void s.wakeLock?.release().catch(() => {});
    session.current = null;
    setPhase('uploading');
    try {
      await s.writes;
      const duration = Math.min(limits.maxRecordingSec, Math.max(0.1, Math.round((clock() - s.startedAt) / 100) / 10));
      await finishTake(s.takeId, duration);
      liveTakes.delete(s.takeId);
      notifyTakesChanged();
      const res = await uploadTake(s.takeId, browserUploadDeps());
      if (!res.ok && res.error !== 'busy') onError(tr.recordings.errors[res.error] ?? tr.recordings.errors.generic);
    } catch {
      liveTakes.delete(s.takeId);
      onError(tr.recordings.errors.generic);
    } finally {
      notifyTakesChanged();
      setPhase('idle');
    }
  }

  if (phase === 'recording') {
    return (
      <div className="flex w-full flex-wrap items-center gap-3 rounded-lg border border-destructive/50 p-3">
        <span className="inline-flex items-center gap-2 font-medium">
          <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-destructive" />
          {tr.recordings.recording}
          <span className="font-mono" aria-live="off">
            {formatTime(elapsed)}
          </span>
        </span>
        <Button type="button" variant="destructive" className="h-14 min-w-28" onClick={() => session.current?.recorder.stop()}>
          <Square aria-hidden className="size-4" />
          {tr.recordings.stop}
        </Button>
        <p role="status" className="w-full text-sm text-muted-foreground">
          {tr.recordings.keepScreenOn}
        </p>
      </div>
    );
  }

  return (
    <Button type="button" className="h-14 min-w-28" disabled={phase === 'uploading'} onClick={() => void start()}>
      <Mic aria-hidden className="size-5" />
      {phase === 'uploading' ? tr.recordings.uploading : tr.recordings.record}
    </Button>
  );
}
