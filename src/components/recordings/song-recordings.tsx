'use client';

import { useState } from 'react';
import type { RecordingView } from '@/features/songs/queries';
import { RecordingItem } from '@/components/recordings/recording-item';
import { FileUploadButton } from '@/components/recordings/file-upload-button';
import { Recorder } from '@/components/recordings/recorder';
import { recordingTitles } from '@/lib/recording/titles';
import type { PlanLimits } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

type Props = { teamId: string; songId: string; recordings: RecordingView[]; names: Record<string, string>; limits: PlanLimits };

/** Recordings of the whole song, not tied to a section: any member records or uploads one. */
export function SongRecordings({ teamId, songId, recordings, names, limits }: Props) {
  const [error, setError] = useState<string | null>(null);
  const titles = recordingTitles(recordings);
  const target = { teamId, songId, sectionId: null, sectionName: tr.recordings.wholeSong };

  return (
    <section aria-labelledby="song-recordings-title" className="my-6 flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 id="song-recordings-title" className="font-heading text-lg font-semibold">
        {tr.recordings.songTitle}
      </h2>
      {recordings.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr.recordings.noSongRecordings}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {recordings.map((r) => (
            <RecordingItem key={r.id} recording={r} title={titles.get(r.id)!} authorName={(r.author_id && names[r.author_id]) || '?'} onError={setError} />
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
    </section>
  );
}
