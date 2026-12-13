import 'server-only';
import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/server';

export type SongSummary = { id: string; title: string; status: string };

/** Live (not trashed) songs of a team, oldest first. RLS limits this to the user's teams. */
export const listSongs = cache(async (teamId: string): Promise<SongSummary[]> => {
  const supabase = await createServerClient();
  const { data } = await supabase
    .from('songs')
    .select('id, title, status')
    .eq('team_id', teamId)
    .is('deleted_at', null)
    .order('created_at');
  return data ?? [];
});
