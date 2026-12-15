import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { LoginForm } from '@/components/login-form';
import { SignedInAs } from '@/components/signed-in-as';
import { createServerClient, siteUrl } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';
import { tr } from '@/lib/i18n/tr';

/** Sign-in form. A browser that is already signed in goes straight on instead of getting another email. */
export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, error } = await searchParams;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const target = safeNext(typeof next === 'string' ? next : null, siteUrl((await headers()).get('origin')));
  if (user && !error) redirect(target);

  return (
    <AuthShell title={tr.auth.loginTitle}>
      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {tr.auth.linkError}
        </p>
      )}
      {user ? (
        <>
          <Link href={target} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">
            {tr.auth.continue}
          </Link>
          <SignedInAs />
        </>
      ) : (
        <LoginForm next={typeof next === 'string' ? next : undefined} />
      )}
    </AuthShell>
  );
}
