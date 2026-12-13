import { redirect } from 'next/navigation';
import { listSongs } from '@/features/songs/queries';
import { tr } from '@/lib/i18n/tr';

export default async function TeamPage({ params }: PageProps<'/t/[teamId]'>) {
  const { teamId } = await params;
  const songs = await listSongs(teamId);
  if (songs.length > 0) redirect(`/t/${teamId}/s/${songs[0].id}`);
  return <p className="text-muted-foreground">{tr.songs.empty}</p>;
}
