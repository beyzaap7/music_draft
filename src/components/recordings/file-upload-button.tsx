'use client';

import { useId, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveFileTake } from '@/lib/recording/local-takes';
import { uploadTake } from '@/lib/recording/upload-take';
import { browserUploadDeps, fileMime, notifyTakesChanged, readDuration } from '@/lib/recording/client-upload';
import { ACCEPT_ATTR, validateRecording } from '@/lib/recording/media';
import type { PlanLimits } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

/** sectionId null: a recording of the whole song. */
export type UploadTarget = { teamId: string; songId: string; sectionId: string | null; sectionName: string };

/** Picks an audio file, keeps a local copy, then sends it. */
export function FileUploadButton({ target, limits, onError }: { target: UploadTarget; limits: PlanLimits; onError: (msg: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    onError(null);
    const mime = fileMime(file);
    const early = validateRecording({ sizeBytes: file.size, durationSec: 1, mime }, limits);
    if (early) return onError(tr.recordings.errors[early]);
    let duration: number;
    try {
      duration = await readDuration(file);
    } catch {
      return onError(tr.recordings.errors.unsupported_format);
    }
    const problem = validateRecording({ sizeBytes: file.size, durationSec: duration, mime }, limits);
    if (problem) return onError(tr.recordings.errors[problem]);

    setBusy(true);
    try {
      const id = await saveFileTake({ ...target, mime, label: null }, new Blob([file], { type: mime }), Math.round(duration * 10) / 10);
      notifyTakesChanged();
      const res = await uploadTake(id, browserUploadDeps());
      if (!res.ok && res.error !== 'busy') onError(tr.recordings.errors[res.error] ?? tr.recordings.errors.generic);
    } finally {
      notifyTakesChanged();
      setBusy(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT_ATTR}
        className="sr-only"
        aria-label={tr.recordings.upload}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void onFile(file);
        }}
      />
      <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Upload aria-hidden className="size-4" />
        {busy ? tr.recordings.uploading : tr.recordings.upload}
      </Button>
    </>
  );
}
