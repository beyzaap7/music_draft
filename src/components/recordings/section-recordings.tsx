'use client';

import { useState } from 'react';
import type { SectionDetail } from '@/features/songs/queries';
import { RecordingItem } from '@/components/recordings/recording-item';
import { FileUploadButton, type UploadTarget } from '@/components/recordings/file-upload-button';
import { Recorder } from '@/components/recordings/recorder';
import type { PlanLimits } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

export type SectionRecordingsProps = {
  section: SectionDetail;
  target: UploadTarget;
  names: Record<string, string>;
  userId: string;
  isOwner: boolean;
  limits: PlanLimits;
};

/** Recordings of one section (selected first), plus record and upload controls. */
export function SectionRecordings({ section, target, names, userId, isOwner, limits }: SectionRecordingsProps) {
  const [error, setError] = useState<string | null>(null);
  // "Kayıt n" numbers follow creation order, independent of which one is selected.
  const order = new Map([...section.recordings].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r, i) => [r.id, i + 1]));

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-sm font-medium text-muted-foreground">{tr.recordings.title}</h4>
      {section.recordings.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr.recordings.noRecordings}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {section.recordings.map((r) => (
            <RecordingItem
              key={r.id}
              recording={r}
              title={r.label || tr.recordings.untitled(order.get(r.id) ?? 0)}
              authorName={(r.author_id && names[r.author_id]) || '?'}
              canDelete={isOwner || r.author_id === userId}
              onError={setError}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Recorder target={target} limits={limits} onError={setError} />
        <FileUploadButton target={target} limits={limits} onError={setError} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
