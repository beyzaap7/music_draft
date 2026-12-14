'use client';

import { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { toast } from 'sonner';
import { playEvents, type Playback } from '@/lib/audio/chord-player';
import { scheduleChords } from '@/lib/audio/voicing';
import type { TimedChord } from '@/lib/theory/chords';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

/** Plays a progression with the simple synth; only one progression sounds at a time. */
export function ListenButton({ timeline, bpm }: { timeline: TimedChord[]; bpm: number | null }) {
  const [playing, setPlaying] = useState(false);
  const ref = useRef<Playback | null>(null);

  useEffect(() => () => ref.current?.stop(), []);

  function toggle() {
    if (ref.current) {
      ref.current.stop();
      return;
    }
    try {
      const p = playEvents(scheduleChords(timeline, bpm));
      ref.current = p;
      setPlaying(true);
      void p.done.then(() => {
        if (ref.current === p) ref.current = null;
        setPlaying(false);
      });
    } catch {
      toast(tr.theory.audioUnavailable);
    }
  }

  return (
    <Button type="button" variant="outline" className="h-11" aria-pressed={playing} disabled={timeline.length === 0} onClick={toggle}>
      {playing ? <Square aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
      {playing ? tr.theory.stop : tr.theory.listen}
    </Button>
  );
}
