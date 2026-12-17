import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSong } from '@/features/songs/queries';
import { getTeamContext } from '@/features/teams/queries';
import { SongHeader } from '@/components/songs/song-header';
import { SectionTable } from '@/components/songs/section-table';
import { PendingTakes } from '@/components/recordings/pending-takes';
import { FullSongPlayer } from '@/components/recordings/full-song-player';
import { SongRecordings } from '@/components/recordings/song-recordings';
import { CommentThread } from '@/components/comments/comment-thread';
import { HarmonyAssistant } from '@/components/theory/harmony-assistant';
import { getProvider } from '@/lib/ai/provider';
import { tr } from '@/lib/i18n/tr';

export default async function SongPage({ params }: PageProps<'/t/[teamId]/s/[songId]'>) {
  const { teamId, songId } = await params;
  const [ctx, detail] = await Promise.all([getTeamContext(teamId), getSong(teamId, songId)]);
  if (!ctx || !detail) notFound();

  if (detail.song.deleted_at) {
    return (
      <div className="flex flex-col gap-2">
        <p>{tr.songs.trashedNotice}</p>
        <Link href={`/t/${teamId}/trash`} className="text-primary underline-offset-4 hover:underline">
          {tr.songs.goToTrash}
        </Link>
      </div>
    );
  }

  return (
    <>
      <SongHeader teamId={teamId} song={detail.song} />
      <FullSongPlayer sections={detail.sections} />
      <SongRecordings teamId={teamId} songId={detail.song.id} recordings={detail.recordings} names={detail.names} limits={detail.limits} />
      <PendingTakes songId={detail.song.id} />
      <section aria-labelledby="song-comments-title" className="my-6 flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 id="song-comments-title" className="font-heading text-lg font-semibold">
          {tr.comments.songTitle}
        </h2>
        <CommentThread target={{ songId: detail.song.id }} comments={detail.comments} names={detail.names} />
      </section>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <SectionTable detail={detail} teamId={teamId} userId={ctx.userId} />
        <HarmonyAssistant
          teamId={teamId}
          song={detail.song}
          sections={detail.sections}
          aiEnabled={getProvider() !== null}
          aiLimit={detail.limits.aiPerDay}
        />
      </div>
    </>
  );
}
