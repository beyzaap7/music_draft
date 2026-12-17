'use client';

import { useId, useState, useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { addComment, deleteComment } from '@/features/recordings/actions';
import { announceTeamChange } from '@/features/realtime/realtime-refresher';
import { Button } from '@/components/ui/button';
import type { CommentTarget, CommentView } from '@/lib/comments';
import { formatTime } from '@/lib/recording/media';
import { tr } from '@/lib/i18n/tr';

export type CommentThreadProps = {
  target: CommentTarget;
  comments: CommentView[];
  names: Record<string, string>;
  /** Current moment of the target recording; new comments can be linked to it. */
  time?: number | null;
  onSeek?: (sec: number) => void;
};

/** Comments on one thing plus the form to add one; any member writes and deletes. */
export function CommentThread({ target, comments, names, time = null, onSeek }: CommentThreadProps) {
  const [body, setBody] = useState('');
  const [link, setLink] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const boxId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    const atSec = link && time !== null ? time : undefined;
    startTransition(async () => {
      const res = await addComment({ target, body: text, atSec });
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
    <div className="flex flex-col gap-2 text-sm text-foreground">
      {comments.length === 0 ? (
        <p className="text-muted-foreground">{tr.comments.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {comments.map((c) => (
            <li key={c.id} data-testid="comment" className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium">{(c.author_id && names[c.author_id]) || '?'}</span>
                {c.at_sec !== null && onSeek && (
                  <button
                    type="button"
                    className="min-h-11 self-start rounded-full bg-muted px-3 font-mono text-xs"
                    aria-label={tr.comments.seek(formatTime(c.at_sec))}
                    onClick={() => onSeek(c.at_sec!)}
                  >
                    {formatTime(c.at_sec)}
                  </button>
                )}
                <p className="whitespace-pre-wrap break-words">{c.body}</p>
              </div>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.comments.delete} disabled={pending} onClick={() => remove(c.id)}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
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
          className="rounded-lg border border-input bg-background px-3 py-2 text-base"
        />
        <div className="flex flex-wrap items-center gap-3">
          {time !== null && (
            <label htmlFor={boxId} className="inline-flex min-h-11 items-center gap-2">
              <input id={boxId} type="checkbox" className="size-5" checked={link} onChange={(e) => setLink(e.target.checked)} />
              {tr.comments.atTime(formatTime(time))}
            </label>
          )}
          <Button type="submit" className="h-11" disabled={pending || !body.trim()}>
            {tr.comments.add}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
