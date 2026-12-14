'use client';

import { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import type { SectionDetail } from '@/features/songs/queries';
import { Button } from '@/components/ui/button';
import { buildPlayQueue, nextPlayable, type QueueItem } from '@/lib/recording/play-queue';
import { tr } from '@/lib/i18n/tr';

const sectionName = (s: SectionDetail) => s.label || tr.sections.kinds[s.kind] || s.kind;

/**
 * Plays each section's selected recording in section order (no mixing). Sections without one are
 * skipped and announced; the next recording is preloaded on a second <audio>.
 */
export function FullSongPlayer({ sections }: { sections: SectionDetail[] }) {
  const playerA = useRef<HTMLAudioElement>(null);
  const playerB = useRef<HTMLAudioElement>(null);
  const player = (n: number) => (n === 0 ? playerA : playerB).current;
  const queue = useRef<QueueItem[]>([]);
  const [current, setCurrent] = useState<QueueItem | null>(null);
  const slot = useRef(0);
  const [index, setIndex] = useState(-1);
  const [skipped, setSkipped] = useState<string[]>([]);
  const playable = sections.some((s) => s.recordings.some((r) => r.is_selected));

  useEffect(() => {
    const a = playerA.current;
    const b = playerB.current;
    return () => {
      a?.pause();
      b?.pause();
    };
  }, []);

  function preload(after: number) {
    const next = nextPlayable(queue.current, after + 1);
    const el = player(1 - slot.current)!;
    if (next >= 0) {
      el.src = queue.current[next].url!;
      el.load();
    } else {
      el.removeAttribute('src');
    }
  }

  function playAt(from: number) {
    const q = queue.current;
    const i = nextPlayable(q, from);
    setSkipped(q.slice(from, i < 0 ? q.length : i).map((item) => item.name));
    if (i < 0) return stop();
    const el = player(slot.current)!;
    if (el.src !== q[i].url) el.src = q[i].url!;
    el.currentTime = 0;
    void el.play().catch(() => stop());
    setIndex(i);
    setCurrent(q[i]);
    preload(i);
  }

  function start() {
    queue.current = buildPlayQueue(sections.map((s) => ({ id: s.id, name: sectionName(s), recordings: s.recordings })));
    slot.current = 0;
    playAt(0);
  }

  function onEnded() {
    player(slot.current)?.pause();
    slot.current = 1 - slot.current;
    playAt(index + 1);
  }

  function stop() {
    player(0)?.pause();
    player(1)?.pause();
    setIndex(-1);
    setCurrent(null);
  }

  // Only the audio in the current slot advances the queue (the other one is the preloaded next item).
  function onEndedA() {
    if (slot.current === 0) onEnded();
  }

  function onEndedB() {
    if (slot.current === 1) onEnded();
  }


  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
      {current ? (
        <>
          <Button type="button" variant="outline" className="h-11" onClick={stop}>
            <Square aria-hidden className="size-4" />
            {tr.player.stop}
          </Button>
          <span className="font-medium">{tr.player.nowPlaying(current.name)}</span>
        </>
      ) : (
        <Button type="button" className="h-11" disabled={!playable} onClick={start}>
          <Play aria-hidden className="size-4" />
          {tr.player.playAll}
        </Button>
      )}
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {current && skipped.map((name) => tr.player.missing(name)).join(' · ')}
      </p>
      <audio ref={playerA} preload="auto" onEnded={onEndedA} className="hidden" />
      <audio ref={playerB} preload="auto" onEnded={onEndedB} className="hidden" />
    </div>
  );
}
