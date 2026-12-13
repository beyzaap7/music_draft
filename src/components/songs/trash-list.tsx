'use client';

import { useState, useTransition } from 'react';
import { RotateCcw } from 'lucide-react';
import { restoreSong } from '@/features/songs/actions';
import { LimitDialog } from '@/components/songs/limit-dialog';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

type Row = { id: string; title: string; daysLeft: number };

/** Trashed songs with days left and a restore button; a full plan opens the limit dialog. */
export function TrashList({ rows }: { rows: Row[] }) {
  const [limitOpen, setLimitOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function restore(id: string) {
    startTransition(async () => {
      const res = await restoreSong(id);
      if (res.error === 'limit') setLimitOpen(true);
      else setError(res.error ? tr.errors.generic : null);
    });
  }

  if (rows.length === 0) return <p className="text-muted-foreground">{tr.trash.empty}</p>;
  return (
    <>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.id} data-testid="trash-row" className="flex items-center gap-3 rounded-lg border bg-card p-3">
            <span className="flex-1 font-medium">{r.title}</span>
            <span className="text-sm text-muted-foreground">{tr.trash.daysLeft(r.daysLeft)}</span>
            <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => restore(r.id)}>
              <RotateCcw aria-hidden className="size-4" />
              {tr.trash.restore}
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <LimitDialog open={limitOpen} onClose={() => setLimitOpen(false)} />
    </>
  );
}
