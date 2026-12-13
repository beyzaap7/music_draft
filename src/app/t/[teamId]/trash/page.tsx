import { notFound } from 'next/navigation';
import { daysLeft, listTrash } from '@/features/songs/queries';
import { getTeamContext } from '@/features/teams/queries';
import { TrashList } from '@/components/songs/trash-list';
import { tr } from '@/lib/i18n/tr';

export default async function TrashPage({ params }: PageProps<'/t/[teamId]/trash'>) {
  const { teamId } = await params;
  const ctx = await getTeamContext(teamId);
  if (!ctx?.isOwner) notFound();
  const songs = await listTrash(teamId);
  const rows = songs.map((s) => ({ id: s.id, title: s.title, daysLeft: daysLeft(s.deleted_at) }));
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-heading text-xl font-semibold">{tr.trash.title}</h2>
      <TrashList rows={rows} />
    </section>
  );
}
