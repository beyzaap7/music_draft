import 'server-only';
import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/server';
import { sectionNames } from '@/lib/section-names';
import { PLAN_LIMITS, type Plan, type PlanLimits } from '@/lib/plans';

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
  /** Display name: the label, else the kind (numbered when repeated). */
  name: string;
  position: number;
  chords: string;
  bars_per_chord: number;
  melody_range: string | null;
  rhythm_density: string | null;
  created_by: string;
  lyrics: LyricIdea[];
  /** Ready recordings: selected first, then oldest first. */
  recordings: RecordingView[];
  /** Oldest first. */
  comments: CommentView[];
};
export type RecordingView = {
  id: string;
  author_id: string | null;
  label: string | null;
  duration_sec: number;
  mime: string;
  is_selected: boolean;
  created_at: string;
  /** Stable playback URL (redirects to a fresh signed Storage URL). */
  url: string;
};
export type CommentView = {
  id: string;
  author_id: string | null;
  body: string;
  recording_id: string | null;
  at_sec: number | null;
  created_at: string;
};
export type SongDetail = {
  song: { id: string; title: string; key: string | null; bpm: number | null; status: string; deleted_at: string | null };
  sections: SectionDetail[];
  /** Ready recordings of the whole song: selected first, then oldest first. */
  recordings: RecordingView[];
  /** Display names of the team's members by user id. */
  names: Record<string, string>;
  limits: PlanLimits;
};

const RECORDING_COLUMNS = 'id, author_id, label, duration_sec, mime, is_selected, created_at, status';
type RecordingRow = Omit<RecordingView, 'url'> & { status: string };

/** Ready recordings, selected first, then oldest first. */
function toRecordingViews(rows: RecordingRow[] | null): RecordingView[] {
  return (rows ?? [])
    .filter((r) => r.status === 'ready')
    .sort((a, b) => Number(b.is_selected) - Number(a.is_selected) || a.created_at.localeCompare(b.created_at))
    .map((r) => ({
      id: r.id,
      author_id: r.author_id,
      label: r.label,
      duration_sec: Number(r.duration_sec),
      mime: r.mime,
      is_selected: r.is_selected,
      created_at: r.created_at,
      url: `/api/recordings/${r.id}`,
    }));
}

/** One song with its sections and lyric ideas; null when the song is not in this team or not visible. */
export const getSong = cache(async (teamId: string, songId: string): Promise<SongDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(songId)) return null;
  const supabase = await createServerClient();
  const [{ data: song }, { data: sections }, { data: songRecordings }, { data: members }, { data: team }] = await Promise.all([
    supabase.from('songs').select('id, title, key, bpm, status, deleted_at').eq('id', songId).eq('team_id', teamId).maybeSingle(),
    supabase
      .from('sections')
      .select(
        `id, kind, label, position, chords, bars_per_chord, melody_range, rhythm_density, created_by,
        lyric_ideas (id, body, is_selected, author_id, created_at),
        recordings (${RECORDING_COLUMNS}),
        comments (id, author_id, body, recording_id, at_sec, created_at)`,
      )
      .eq('song_id', songId)
      .order('position'),
    supabase.from('recordings').select(RECORDING_COLUMNS).eq('song_id', songId).is('section_id', null),
    supabase.from('team_members').select('user_id').eq('team_id', teamId),
    supabase.from('teams').select('plan').eq('id', teamId).maybeSingle(),
  ]);
  if (!song) return null;

  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from('profiles').select('id, display_name').in('id', ids)
    : { data: [] as { id: string; display_name: string | null }[] };
  const displayNames = sectionNames(sections ?? []);
  return {
    song,
    recordings: toRecordingViews(songRecordings),
    sections: (sections ?? []).map(({ lyric_ideas, recordings, comments, ...s }, i) => ({
      ...s,
      name: displayNames[i],
      lyrics: [...(lyric_ideas ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      recordings: toRecordingViews(recordings),
      comments: [...(comments ?? [])]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((c) => ({ ...c, at_sec: c.at_sec === null ? null : Number(c.at_sec) })),
    })),
    limits: PLAN_LIMITS[(team?.plan ?? 'free') as Plan] ?? PLAN_LIMITS.free,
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
