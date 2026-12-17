'use client';

import { useRef, useState, useTransition } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { deleteRecording, selectRecording } from '@/features/recordings/actions';
import type { RecordingView } from '@/features/songs/queries';
import { CommentToggle } from '@/components/comments/comment-toggle';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/recording/media';
import { tr } from '@/lib/i18n/tr';
import { announceTeamChange } from '@/features/realtime/realtime-refresher';

export type RecordingItemProps = {
  recording: RecordingView;
  title: string;
  names: Record<string, string>;
  onError: (msg: string | null) => void;
};

/** One recording: title, author, length, native player, select, delete and its comments. */
export function RecordingItem({ recording, title, names, onError }: RecordingItemProps) {
  const audio = useRef<HTMLAudioElement>(null);
  /** Last played or paused moment; null until the player is used. */
  const [time, setTime] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  function toggleSelect() {
    startTransition(async () => {
      const res = await selectRecording(recording.id, !recording.is_selected);
      onError(res.error ? (tr.recordings.errors[res.error] ?? tr.recordings.errors.generic) : null);
    });
  }

  function seek(sec: number) {
    if (!audio.current) return;
    audio.current.currentTime = sec;
    void audio.current.play().catch(() => {});
  }

  function remove() {
    if (!window.confirm(tr.recordings.confirmDelete)) return;
    startTransition(async () => {
      const res = await deleteRecording(recording.id);
      onError(res.error ? tr.errors.generic : null);
      if (!res.error) announceTeamChange();
    });
  }

  return (
    <li data-testid="recording-item" className="flex flex-col gap-2 rounded-lg border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{title}</span>
        {recording.is_selected && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
            <Check aria-hidden className="size-3" />
            {tr.recordings.selected}
          </span>
        )}
        <span className="text-sm text-muted-foreground">
          {tr.recordings.by((recording.author_id && names[recording.author_id]) || '?')} · <span className="font-mono">{formatTime(recording.duration_sec)}</span>
        </span>
      </div>
      <audio
        ref={audio}
        controls
        preload="metadata"
        src={recording.url}
        className="h-11 w-full"
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPause={(e) => setTime(e.currentTarget.currentTime)}
      />
      <div className="flex flex-wrap gap-1">
        <Button type="button" variant={recording.is_selected ? 'ghost' : 'outline'} className="h-11" disabled={pending} onClick={toggleSelect}>
          {recording.is_selected ? tr.recordings.unselect : tr.recordings.select}
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.recordings.delete} disabled={pending} onClick={remove}>
          <Trash2 aria-hidden className="size-4" />
        </Button>
        <CommentToggle target={{ recordingId: recording.id }} comments={recording.comments} names={names} time={time} onSeek={seek} />
      </div>
    </li>
  );
}
