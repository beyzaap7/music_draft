'use client';

import { useState } from 'react';
import type { SectionDetail } from '@/features/songs/queries';
import { RecordingItem } from '@/components/recordings/recording-item';
import { FileUploadButton, type UploadTarget } from '@/components/recordings/file-upload-button';
import { Recorder } from '@/components/recordings/recorder';
import { CommentThread } from '@/components/comments/comment-thread';
import { recordingTitles } from '@/lib/recording/titles';
import type { PlanLimits } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

export type SectionRecordingsProps = {
  section: SectionDetail;
  target: UploadTarget;
  names: Record<string, string>;
  limits: PlanLimits;
};

/** Recordings of one section (selected first), record and upload controls, and the section's comments. */
export function SectionRecordings({ section, target, names, limits }: SectionRecordingsProps) {
  const [error, setError] = useState<string | null>(null);
  const titles = recordingTitles(section.recordings);

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-sm font-medium text-muted-foreground">{tr.recordings.title}</h4>
      {section.recordings.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr.recordings.noRecordings}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {section.recordings.map((r) => (
            <RecordingItem key={r.id} recording={r} title={titles.get(r.id)!} names={names} onError={setError} />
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
      <div data-testid="section-comments" className="flex flex-col gap-2">
        <h4 className="text-sm font-medium text-muted-foreground">{tr.comments.title}</h4>
        <CommentThread target={{ sectionId: section.id }} comments={section.comments} names={names} />
      </div>
    </div>
  );
}
