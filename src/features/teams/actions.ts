'use server';

import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { tr } from '@/lib/i18n/tr';

export async function createTeam(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const name = String(formData.get('name') ?? '').trim();
  if (!name) return { error: tr.onboarding.nameRequired };

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc('create_team', { p_name: name });
  if (error || !data) return { error: tr.errors.generic };
  redirect(`/t/${data}`);
}

export async function switchTeam(teamId: string) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // RLS only returns teams the user belongs to.
  const { data: team } = await supabase.from('teams').select('id').eq('id', teamId).maybeSingle();
  if (!team) redirect('/');
  await supabase.from('profiles').update({ last_team_id: team.id }).eq('id', user.id);
  redirect(`/t/${team.id}`);
}
