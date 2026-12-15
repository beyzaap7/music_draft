'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient, siteUrl } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';
import { tr } from '@/lib/i18n/tr';

export type MagicLinkState = { sent?: boolean; error?: string };

export async function sendMagicLink(_prev: MagicLinkState, formData: FormData): Promise<MagicLinkState> {
  const email = String(formData.get('email') ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: tr.auth.invalidEmail };

  const origin = siteUrl((await headers()).get('origin'));
  const next = safeNext(String(formData.get('next') ?? ''), origin);
  const supabase = await createServerClient();
  // A login form left open in another tab: this browser is already signed in, so no email is needed.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect(next);

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}${next}`, shouldCreateUser: true },
  });
  if (error) return { error: tr.errors.generic };
  return { sent: true };
}

/** Signs out this browser only; the user's other devices stay signed in. */
export async function signOut(formData: FormData) {
  const next = safeNext(String(formData.get('next') ?? ''), siteUrl((await headers()).get('origin')));
  const supabase = await createServerClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect(next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`);
}
