'use client';

import { useId, useState, useTransition } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { addLyric, deleteLyric, selectLyric } from '@/features/songs/actions';
import type { LyricIdea } from '@/features/songs/queries';
import { AutosaveField } from '@/components/songs/autosave-field';
import { CommentToggle } from '@/components/comments/comment-toggle';
import { Button } from '@/components/ui/button';
import { announceTeamChange } from '@/features/realtime/realtime-refresher';
import { tr } from '@/lib/i18n/tr';

type Props = { sectionId: string; lyrics: LyricIdea[]; names: Record<string, string>; userId: string };

/** Lyric ideas of a section: selected one first; anyone selects, only the author edits, anyone deletes and comments. */
export function LyricIdeas({ sectionId, lyrics, names, userId }: Props) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputId = useId();
  const ordered = [...lyrics].sort((a, b) => Number(b.is_selected) - Number(a.is_selected));

  const run = (fn: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      setError(res.error ?? null);
    });

  const remove = (id: string) =>
    run(async () => {
      const res = await deleteLyric(id);
      if (!res.error) announceTeamChange();
      return res;
    });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addLyric(sectionId, draft);
      setError(res.error ?? null);
      if (!res.error) {
        setDraft('');
        setAdding(false);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">{tr.sections.lyricsLabel}</span>
      <ul className="flex flex-col gap-2">
        {ordered.map((l) => {
          const mine = l.author_id === userId;
          return (
            <li
              key={l.id}
              data-testid="lyric-idea"
              className={l.is_selected ? 'rounded-lg border-2 border-primary p-3' : 'rounded-lg border p-3'}
            >
              {editing === l.id && mine ? (
                <AutosaveField table="lyric_ideas" id={l.id} field="body" value={l.body} label={tr.sections.lyricsLabel} hideLabel variant="textarea" />
              ) : (
                <p className="whitespace-pre-wrap">{l.body}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                {l.is_selected && <span className="mr-1 rounded bg-primary px-2 py-0.5 font-medium text-primary-foreground">{tr.lyrics.selected}</span>}
                <span className="mr-auto">{names[l.author_id] || tr.conflict.someone}</span>
                <Button type="button" variant="ghost" size="sm" className="h-11" disabled={pending}
                  onClick={() => run(() => selectLyric(l.id, !l.is_selected))}>
                  <Check aria-hidden className="size-4" />
                  {l.is_selected ? tr.lyrics.unselect : tr.lyrics.select}
                </Button>
                {mine && (
                  <Button type="button" variant="ghost" size="sm" className="h-11" onClick={() => setEditing(editing === l.id ? null : l.id)}>
                    <Pencil aria-hidden className="size-4" />
                    {editing === l.id ? tr.lyrics.done : tr.lyrics.edit}
                  </Button>
                )}
                <Button type="button" variant="ghost" size="sm" className="h-11" disabled={pending}
                  onClick={() => window.confirm(tr.lyrics.confirmDelete) && remove(l.id)}>
                  <Trash2 aria-hidden className="size-4" />
                  {tr.lyrics.delete}
                </Button>
                <CommentToggle target={{ lyricIdeaId: l.id }} comments={l.comments} names={names} />
              </div>
            </li>
          );
        })}
      </ul>
      {adding ? (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor={inputId} className="sr-only">
            {tr.lyrics.ideaLabel}
          </label>
          <textarea
            id={inputId}
            autoFocus
            required
            maxLength={4000}
            rows={3}
            value={draft}
            placeholder={tr.lyrics.placeholder}
            onChange={(e) => setDraft(e.target.value)}
            className="min-h-11 rounded-lg border border-input bg-background px-3 py-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex gap-2">
            <Button type="submit" className="h-11" disabled={pending}>
              {tr.lyrics.save}
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setAdding(false)}>
              {tr.invite.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="ghost" className="h-11 self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden className="size-4" />
          {tr.lyrics.add}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
