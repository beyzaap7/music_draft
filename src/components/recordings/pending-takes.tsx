'use client';

import { useCallback, useEffect, useState } from 'react';
import { getTakeBlob, listTakes, liveTakes, removeTake, type LocalTake } from '@/lib/recording/local-takes';
import { uploadTake } from '@/lib/recording/upload-take';
import { browserUploadDeps, notifyTakesChanged, TAKES_EVENT } from '@/lib/recording/client-upload';
import { baseMime, formatTime } from '@/lib/recording/media';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

const EXT: Record<string, string> = {
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a', 'audio/mpeg': 'mp3',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg',
};

/** Saves a local take as a file, so audio the server refuses is never trapped in the browser. */
async function downloadTake(t: LocalTake) {
  const url = URL.createObjectURL(await getTakeBlob(t.id));
  const a = document.createElement('a');
  const stamp = new Date(t.createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `${t.sectionName}-${stamp}.${EXT[baseMime(t.mime)] ?? 'webm'}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Takes of this song that exist only on this device; retried on mount and when the connection returns. */
export function PendingTakes({ songId }: { songId: string }) {
  const [takes, setTakes] = useState<LocalTake[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTakes((await listTakes(songId)).filter((t) => !liveTakes.has(t.id)));
    } catch {
      setTakes([]);
    }
  }, [songId]);

  const retry = useCallback(
    async (ids: string[]) => {
      setBusy(true);
      try {
        for (const id of ids) await uploadTake(id, browserUploadDeps());
      } finally {
        setBusy(false);
        notifyTakesChanged();
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    // Takes left from an earlier visit (failed upload, closed tab) are retried once on arrival.
    void listTakes(songId)
      .then((all) => all.filter((t) => t.state === 'failed' || t.state === 'ready').filter((t) => !liveTakes.has(t.id)))
      .then((left) => {
        if (!cancelled && left.length) return retry(left.map((t) => t.id));
      })
      .catch(() => {});
    const onChange = () => void load();
    const onOnline = () => void listTakes(songId).then((all) => retry(all.filter((t) => t.state === 'failed').map((t) => t.id)));
    window.addEventListener(TAKES_EVENT, onChange);
    window.addEventListener('online', onOnline);
    // No initial load needed: the arrival retry above notifies when it finishes, which loads the list.
    return () => {
      cancelled = true;
      window.removeEventListener(TAKES_EVENT, onChange);
      window.removeEventListener('online', onOnline);
    };
  }, [songId, load, retry]);

  // A take being uploaded right now shows as pending only if it fails.
  const visible = takes.filter((t) => t.state === 'failed');
  if (visible.length === 0) return null;

  return (
    <section aria-labelledby="pending-takes-title" className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-card p-4">
      <h2 id="pending-takes-title" className="font-heading font-semibold">
        {tr.recordings.pendingTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{tr.recordings.pendingHint}</p>
      <ul className="flex flex-col gap-2">
        {visible.map((t) => (
          <li key={t.id} data-testid="pending-take" className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t.sectionName}</span>
            <span className="font-mono text-sm">{formatTime(t.durationSec ?? 0)}</span>
            <span className="text-sm text-destructive">{tr.recordings.errors[t.error ?? 'generic'] ?? tr.recordings.errors.generic}</span>
            <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void retry([t.id])}>
              {tr.recordings.retry}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => void downloadTake(t)}>
              {tr.recordings.download}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(tr.recordings.confirmDiscard)) return;
                await removeTake(t.id);
                notifyTakesChanged();
              }}
            >
              {tr.recordings.discard}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
