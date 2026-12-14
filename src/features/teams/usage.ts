import 'server-only';
import { createServerClient } from '@/lib/supabase/server';
import type { Meter, Plan } from '@/lib/plans';

export type TeamUsage = { plan: Plan; songs: Meter; storage: Meter; ai: Meter };

const meter = (m: { used?: unknown; limit?: unknown } | undefined): Meter => ({
  used: Number(m?.used ?? 0),
  limit: m?.limit === null || m?.limit === undefined ? null : Number(m.limit),
});

/** Plan and usage of a team (songs, storage, AI today); null for non-members. */
export async function getTeamUsage(teamId: string): Promise<TeamUsage | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc('team_usage', { p_team: teamId });
  if (error || !data) return null;
  const u = data as { plan?: string; songs?: object; storage?: object; ai?: object };
  return {
    plan: u.plan === 'pro' ? 'pro' : 'free',
    songs: meter(u.songs),
    storage: meter(u.storage),
    ai: meter(u.ai),
  };
}
