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

export type LyricIdea = { id: string; body: string; is_selected: boolean; author_id: string; created_at: string };
export type SectionDetail = {
  id: string;
  kind: string;
  label: string | null;
  position: number;
  chords: string;
  bars_per_chord: number;
  created_by: string;
  lyrics: LyricIdea[];
};
export type SongDetail = {
  song: { id: string; title: string; key: string | null; bpm: number | null; status: string; deleted_at: string | null };
  sections: SectionDetail[];
  /** Display names of the team's members by user id. */
  names: Record<string, string>;
};

/** One song with its sections and lyric ideas; null when the song is not in this team or not visible. */
export const getSong = cache(async (teamId: string, songId: string): Promise<SongDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(songId)) return null;
  const supabase = await createServerClient();
  const [{ data: song }, { data: sections }, { data: members }] = await Promise.all([
    supabase.from('songs').select('id, title, key, bpm, status, deleted_at').eq('id', songId).eq('team_id', teamId).maybeSingle(),
    supabase
      .from('sections')
      .select('id, kind, label, position, chords, bars_per_chord, created_by, lyric_ideas (id, body, is_selected, author_id, created_at)')
      .eq('song_id', songId)
      .order('position'),
    supabase.from('team_members').select('user_id').eq('team_id', teamId),
  ]);
  if (!song) return null;
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from('profiles').select('id, display_name').in('id', ids)
    : { data: [] as { id: string; display_name: string | null }[] };
  return {
    song,
    sections: (sections ?? []).map(({ lyric_ideas, ...s }) => ({
      ...s,
      lyrics: [...(lyric_ideas ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    })),
    names: Object.fromEntries((profiles ?? []).map((p) => [p.id, p.display_name ?? ''])),
  };
});

export type TrashedSong = { id: string; title: string; deleted_at: string };

/** Songs trashed within the last 30 days, newest first. */
export async function listTrash(teamId: string): Promise<TrashedSong[]> {
  const supabase = await createServerClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await supabase
    .from('songs')
    .select('id, title, deleted_at')
    .eq('team_id', teamId)
    .gt('deleted_at', since)
    .order('deleted_at', { ascending: false });
  return (data ?? []) as TrashedSong[];
}

/** Whole days left before a trashed song is purged. */
export function daysLeft(deletedAt: string, now = Date.now()): number {
  return Math.max(0, 30 - Math.floor((now - Date.parse(deletedAt)) / 86_400_000));
}
