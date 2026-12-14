'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { createSong } from '@/features/songs/actions';
import type { SongSummary } from '@/features/songs/queries';
import { LimitDialog } from '@/components/songs/limit-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from '@/lib/i18n/tr';
import { cn } from '@/lib/utils';

/** Song tabs of the team with an inline "new song" form; opens the limit dialog when the plan is full. */
export function SongTabs({ teamId, songs, limit }: { teamId: string; songs: SongSummary[]; limit: number | null }) {
  const { songId } = useParams<{ songId?: string }>();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [limitOpen, setLimitOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createSong(teamId, title);
      if ('id' in res) {
        setTitle('');
        setAdding(false);
        setError(null);
        router.push(`/t/${teamId}/s/${res.id}`);
      } else if (res.error === 'limit') {
        setLimitOpen(true);
      } else {
        setError(res.error === 'invalid' ? tr.fields.required : tr.errors.generic);
      }
    });
  }

  return (
    <div className="mb-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={tr.songs.listLabel} className="flex flex-wrap gap-1">
          {songs.map((s) => (
            <Link
              key={s.id}
              href={`/t/${teamId}/s/${s.id}`}
              aria-current={s.id === songId ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center rounded-lg px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                s.id === songId ? 'bg-foreground text-background' : 'hover:bg-muted',
              )}
            >
              {s.title}
            </Link>
          ))}
        </nav>
        {!adding && (
          <Button type="button" variant="ghost" className="h-11" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            {tr.songs.newSong}
          </Button>
        )}
        {limit !== null && (
          <span className="ml-auto text-sm text-muted-foreground">{tr.songs.count(songs.length, limit)}</span>
        )}
      </div>
      {adding && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={inputId}>{tr.songs.newTitleLabel}</Label>
            <Input
              id={inputId}
              required
              autoFocus
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-11 w-64"
            />
          </div>
          <Button type="submit" disabled={pending} className="h-11">
            {tr.songs.create}
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={() => setAdding(false)}>
            {tr.invite.cancel}
          </Button>
          {error && (
            <p role="alert" className="w-full text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      )}
      <LimitDialog open={limitOpen} onClose={() => setLimitOpen(false)} />
    </div>
  );
}
