import { AuthShell } from '@/components/auth-shell';
import { LoginForm } from '@/components/login-form';
import { tr } from '@/lib/i18n/tr';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, error } = await searchParams;
  return (
    <AuthShell title={tr.auth.loginTitle}>
      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {tr.auth.linkError}
        </p>
      )}
      <LoginForm next={typeof next === 'string' ? next : undefined} />
    </AuthShell>
  );
}
