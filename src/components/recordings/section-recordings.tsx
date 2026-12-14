'use client';

import { useRef, useState } from 'react';
import type { SectionDetail } from '@/features/songs/queries';
import { RecordingItem } from '@/components/recordings/recording-item';
import { FileUploadButton, type UploadTarget } from '@/components/recordings/file-upload-button';
import { Recorder } from '@/components/recordings/recorder';
import { Comments, type ActiveRecording } from '@/components/recordings/comments';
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
  const [active, setActive] = useState<ActiveRecording | null>(null);
  const players = useRef(new Map<string, HTMLAudioElement>());
  // "Kayıt n" numbers follow creation order, independent of which one is selected.
  const order = new Map([...section.recordings].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r, i) => [r.id, i + 1]));
  const titles = new Map(section.recordings.map((r) => [r.id, r.label || tr.recordings.untitled(order.get(r.id) ?? 0)]));
  const current = active && titles.has(active.id) ? active : null;

  function seek(recordingId: string, sec: number) {
    const audio = players.current.get(recordingId);
    if (!audio) return;
    audio.currentTime = sec;
    void audio.play().catch(() => {});
  }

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
              ref={(el) => {
                if (el) players.current.set(r.id, el);
                else players.current.delete(r.id);
              }}
              title={titles.get(r.id)!}
              authorName={(r.author_id && names[r.author_id]) || '?'}
              canDelete={isOwner || r.author_id === userId}
              onError={setError}
              onTime={(time) => setActive({ id: r.id, title: titles.get(r.id)!, time })}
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
      <Comments
        sectionId={section.id}
        comments={section.comments}
        names={names}
        userId={userId}
        isOwner={isOwner}
        active={current}
        titles={titles}
        onSeek={seek}
      />
    </div>
  );
}
