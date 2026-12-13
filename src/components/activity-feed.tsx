import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { listSongs } from '@/features/songs/queries';
import { formatActivity, relativeTime } from '@/lib/activity-format';
import { tr } from '@/lib/i18n/tr';

/** Last 20 activity entries of the team for the side panel. */
export async function ActivityFeed({ teamId }: { teamId: string }) {
  const supabase = await createServerClient();
  const [{ data: rows }, songs] = await Promise.all([
    supabase.from('activity').select('id, actor_id, verb, song_id, target, created_at').eq('team_id', teamId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20),
    listSongs(teamId),
  ]);
  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_id).filter((x): x is string => !!x))];
  const { data: profiles } = actorIds.length
    ? await supabase.from('profiles').select('id, display_name').in('id', actorIds)
    : { data: [] as { id: string; display_name: string | null }[] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.display_name || tr.conflict.someone]));
  const live = new Set(songs.map((s) => s.id));
  const now = new Date();

  return (
    <section data-testid="activity-feed" className="flex flex-col gap-2">
      <h2 className="px-3 text-xs uppercase tracking-wide text-sidebar-foreground/70">{tr.activity.title}</h2>
      {!rows?.length && <p className="px-3 text-sm text-sidebar-foreground/70">{tr.activity.empty}</p>}
      <ul className="flex flex-col gap-1">
        {(rows ?? []).map((r) => {
          const text = formatActivity({ verb: r.verb, target: (r.target ?? {}) as Record<string, unknown> }, (r.actor_id && nameOf.get(r.actor_id)) || tr.conflict.someone);
          return (
            <li key={r.id} className="rounded-lg px-3 py-1.5 text-sm">
              {r.song_id && live.has(r.song_id) ? (
                <Link href={`/t/${teamId}/s/${r.song_id}`} className="hover:underline">
                  {text}
                </Link>
              ) : (
                text
              )}
              <span className="block text-xs text-sidebar-foreground/70">{relativeTime(r.created_at, now)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
