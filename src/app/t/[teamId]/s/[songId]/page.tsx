import { notFound } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';

export default async function SongPage({ params }: PageProps<'/t/[teamId]/s/[songId]'>) {
  const { teamId, songId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(songId)) notFound();
  const supabase = await createServerClient();
  const { data: song } = await supabase.from('songs').select('title').eq('id', songId).eq('team_id', teamId).maybeSingle();
  if (!song) notFound();
  return <h2 className="font-heading text-2xl font-semibold">{song.title}</h2>;
}
