'use server';

import { refresh } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { validateField } from '@/lib/field-rules';
import type { TablesInsert } from '@/lib/supabase/database.types';

export type CreateSongResult = { id: string } | { error: 'limit' | 'invalid' | 'generic' };

export async function createSong(teamId: string, title: string): Promise<CreateSongResult> {
  const v = validateField('songs', 'title', title);
  if (!v.ok) return { error: 'invalid' };
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from('songs')
    // created_by is filled by a DB trigger (and is not insertable by clients).
    .insert({ team_id: teamId, title: v.value as string } as TablesInsert<'songs'>)
    .select('id')
    .single();
  if (error?.message.includes('song_limit_reached')) return { error: 'limit' };
  if (error || !data) return { error: 'generic' };
  refresh();
  return { id: data.id };
}
