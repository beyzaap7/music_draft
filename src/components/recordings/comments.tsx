'use client';

import { useId, useState, useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { addComment, deleteComment } from '@/features/recordings/actions';
import type { CommentView } from '@/features/songs/queries';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/recording/media';
import { tr } from '@/lib/i18n/tr';
import { announceTeamChange } from '@/features/realtime/realtime-refresher';

export type ActiveRecording = { id: string; title: string; time: number };

export type CommentsProps = {
  sectionId: string;
  comments: CommentView[];
  names: Record<string, string>;
  userId: string;
  isOwner: boolean;
  /** The recording last played or paused in this section; comments can be linked to its current moment. */
  active: ActiveRecording | null;
  titles: Map<string, string>;
  onSeek: (recordingId: string, sec: number) => void;
};

/** Section comments; a comment may point at a moment ("Kayıt 2 · 0:12") that seeks the player. */
export function Comments({ sectionId, comments, names, userId, isOwner, active, titles, onSeek }: CommentsProps) {
  const [body, setBody] = useState('');
  const [link, setLink] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const boxId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    const at = link && active ? { recordingId: active.id, atSec: active.time } : {};
    startTransition(async () => {
      const res = await addComment({ sectionId, body: text, ...at });
      if (res.error) setError(tr.errors.generic);
      else {
        setError(null);
        setBody('');
      }
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const res = await deleteComment(id);
      setError(res.error ? tr.errors.generic : null);
      if (!res.error) announceTeamChange();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-medium text-muted-foreground">{tr.comments.title}</h4>
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr.comments.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {comments.map((c) => (
            <li key={c.id} data-testid="comment" className="flex items-start gap-2 text-sm">
              <div className="flex flex-1 flex-col gap-1">
                <span className="font-medium">{(c.author_id && names[c.author_id]) || '?'}</span>
                {c.recording_id && c.at_sec !== null && titles.has(c.recording_id) && (
                  <button
                    type="button"
                    className="min-h-11 self-start rounded-full bg-muted px-3 font-mono text-xs"
                    onClick={() => onSeek(c.recording_id!, c.at_sec!)}
                  >
                    {`${titles.get(c.recording_id)} · ${formatTime(c.at_sec)}`}
                  </button>
                )}
                <p className="whitespace-pre-wrap">{c.body}</p>
              </div>
              {(isOwner || c.author_id === userId) && (
                <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.comments.delete} disabled={pending} onClick={() => remove(c.id)}>
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <textarea
          value={body}
          maxLength={2000}
          onChange={(e) => setBody(e.target.value)}
          placeholder={tr.comments.placeholder}
          aria-label={tr.comments.placeholder}
          rows={2}
          className="rounded-lg border border-input bg-background px-3 py-2"
        />
        <div className="flex flex-wrap items-center gap-3">
          {active && (
            <label htmlFor={boxId} className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input id={boxId} type="checkbox" className="size-5" checked={link} onChange={(e) => setLink(e.target.checked)} />
              {tr.comments.atTime(formatTime(active.time))}
            </label>
          )}
          <Button type="submit" className="h-11" disabled={pending || !body.trim()}>
            {tr.comments.add}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
