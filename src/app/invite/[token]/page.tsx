import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { JoinTeamForm } from '@/components/join-team-form';
import { SignedInAs } from '@/components/signed-in-as';
import { createServerClient } from '@/lib/supabase/server';
import { inviteErrorMessage } from '@/lib/invite-errors';
import { tr } from '@/lib/i18n/tr';

type Peek = { team_name: string | null; error: string | null };

export default async function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/i.test(token);

  let peek: Peek = { team_name: null, error: 'invite_not_found' };
  if (valid) {
    const supabase = await createServerClient();
    const { data } = await supabase.rpc('peek_invite', { p_token: token });
    if (data) peek = data as Peek;
  }

  return (
    <AuthShell
      title={tr.invite.joinTitle}
      description={!peek.error && peek.team_name ? tr.invite.joinTo(peek.team_name) : undefined}
    >
      {peek.error ? (
        <div className="flex flex-col gap-4">
          <p role="alert" className="text-sm text-destructive">
            {inviteErrorMessage(peek.error)}
          </p>
          <Link href="/" className="text-sm underline underline-offset-4">
            {tr.invite.goHome}
          </Link>
        </div>
      ) : (
        <JoinTeamForm token={token} />
      )}
      <SignedInAs next={`/invite/${token}`} />
    </AuthShell>
  );
}
