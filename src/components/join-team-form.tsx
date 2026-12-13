'use client';

import { useActionState } from 'react';
import { acceptInvite } from '@/features/teams/invite-actions';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

export function JoinTeamForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvite, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-11">
        {tr.invite.join}
      </Button>
    </form>
  );
}
