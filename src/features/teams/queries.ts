import 'server-only';
import { cache } from 'react';
import { createServerClient } from '@/lib/supabase/server';

export type TeamContext = {
  userId: string;
  team: { id: string; name: string; plan: string };
  teams: { id: string; name: string }[];
  isOwner: boolean;
};

/** Loads the team the user is viewing; null when the user is not a member (RLS hides it). */
export const getTeamContext = cache(async (teamId: string): Promise<TeamContext | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return null;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: teams }, { data: membership }] = await Promise.all([
    supabase.from('teams').select('id, name, plan').order('created_at'),
    supabase.from('team_members').select('role').eq('team_id', teamId).eq('user_id', user.id).maybeSingle(),
  ]);
  const team = teams?.find((t) => t.id === teamId);
  if (!team || !membership) return null;

  return {
    userId: user.id,
    team,
    teams: (teams ?? []).map(({ id, name }) => ({ id, name })),
    isOwner: membership.role === 'owner',
  };
});
