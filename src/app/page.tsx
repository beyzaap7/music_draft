import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';

/** Routes a signed-in user to their last team, the first team, or onboarding. */
export default async function Home() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from('profiles').select('last_team_id').eq('id', user.id).maybeSingle(),
    supabase.from('team_members').select('team_id, joined_at').eq('user_id', user.id).order('joined_at'),
  ]);

  const teamIds = (memberships ?? []).map((m) => m.team_id);
  if (teamIds.length === 0) redirect('/onboarding');
  const target = profile?.last_team_id && teamIds.includes(profile.last_team_id) ? profile.last_team_id : teamIds[0];
  redirect(`/t/${target}`);
}
