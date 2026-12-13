'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createMailerClient, createServerClient, siteUrl } from '@/lib/supabase/server';
import { inviteErrorMessage } from '@/lib/invite-errors';
import { tr } from '@/lib/i18n/tr';

type Result = { error?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owner-only (RLS): stores the invite and emails a sign-in link that lands on /invite/<token>. */
export async function createInvite(teamId: string, email: string): Promise<Result> {
  const address = email.trim().toLowerCase();
  if (!EMAIL_RE.test(address)) return { error: tr.auth.invalidEmail };

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: tr.errors.generic };

  const { data: invite, error } = await supabase
    .from('invites')
    .insert({ team_id: teamId, email: address, invited_by: user.id })
    .select('token')
    .single();
  if (error || !invite) {
    if (error?.code === 'P0001') return { error: inviteErrorMessage(error.message) };
    return { error: error?.code === '42501' ? tr.errors.not_owner : tr.errors.generic };
  }

  const origin = siteUrl((await headers()).get('origin'));
  const { error: mailError } = await createMailerClient().auth.signInWithOtp({
    email: address,
    options: { emailRedirectTo: `${origin}/invite/${invite.token}`, shouldCreateUser: true },
  });
  if (mailError) return { error: tr.invite.mailFailed };

  revalidatePath(`/t/${teamId}`, 'layout');
  return {};
}

export async function revokeInvite(inviteId: string): Promise<Result> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from('invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', inviteId)
    .select('team_id')
    .maybeSingle();
  if (error || !data) return { error: tr.errors.not_owner };
  revalidatePath(`/t/${data.team_id}`, 'layout');
  return {};
}

export async function removeMember(teamId: string, userId: string): Promise<Result> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('remove_member', { p_team: teamId, p_user: userId });
  if (error) return { error: (tr.errors as Record<string, string>)[error.message] ?? tr.errors.generic };
  revalidatePath(`/t/${teamId}`, 'layout');
  return {};
}

export async function acceptInvite(_prev: Result, formData: FormData): Promise<Result> {
  const token = String(formData.get('token') ?? '');
  const supabase = await createServerClient();
  const { data: teamId, error } = await supabase.rpc('accept_invite', { p_token: token });
  if (error || !teamId) return { error: inviteErrorMessage(error?.message ?? '') };
  redirect(`/t/${teamId}`);
}
