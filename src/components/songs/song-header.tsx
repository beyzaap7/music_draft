'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { trashSong } from '@/features/songs/actions';
import type { SongDetail } from '@/features/songs/queries';
import { AutosaveField } from '@/components/songs/autosave-field';
import { Button } from '@/components/ui/button';
import { SONG_STATUSES } from '@/lib/field-rules';
import { tr } from '@/lib/i18n/tr';

/** Song title, key, BPM and status, all autosaved; owner can move the song to the trash. */
export function SongHeader({ teamId, song, isOwner }: { teamId: string; song: SongDetail['song']; isOwner: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function trash() {
    if (!window.confirm(tr.songs.confirmTrash)) return;
    startTransition(async () => {
      const res = await trashSong(song.id);
      if (!res.error) router.push(`/t/${teamId}`);
    });
  }

  return (
    <header className="mb-6 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <AutosaveField table="songs" id={song.id} field="title" value={song.title} label={tr.songs.titleLabel} hideLabel className="h-12 font-heading text-2xl font-semibold" />
        </div>
        {isOwner && (
          <Button type="button" variant="ghost" className="h-11" onClick={trash} disabled={pending}>
            <Trash2 aria-hidden className="size-4" />
            {tr.songs.trashSong}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:max-w-md">
        <AutosaveField table="songs" id={song.id} field="key" value={song.key ?? ''} label={tr.songs.keyLabel} className="font-mono" />
        <AutosaveField table="songs" id={song.id} field="bpm" value={song.bpm?.toString() ?? ''} label={tr.songs.bpmLabel} inputMode="numeric" />
        <AutosaveField
          table="songs"
          id={song.id}
          field="status"
          value={song.status}
          label={tr.songs.statusLabel}
          variant="select"
          options={SONG_STATUSES.map((v) => ({ value: v, label: tr.songs.status[v] }))}
        />
      </div>
    </header>
  );
}
