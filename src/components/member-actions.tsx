'use client';

import { useTransition } from 'react';
import { toast } from 'sonner';
import { removeMember, revokeInvite } from '@/features/teams/invite-actions';
import { tr } from '@/lib/i18n/tr';

const cls =
  'min-h-11 rounded-lg px-3 text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none disabled:opacity-50';

export function RemoveMemberButton({ teamId, userId, className = cls }: { teamId: string; userId: string; className?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() =>
        start(async () => {
          const res = await removeMember(teamId, userId);
          if (res.error) toast.error(res.error);
        })
      }
    >
      {tr.team.remove}
    </button>
  );
}

export function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={cls}
      onClick={() =>
        start(async () => {
          const res = await revokeInvite(inviteId);
          if (res.error) toast.error(res.error);
        })
      }
    >
      {tr.invite.revoke}
    </button>
  );
}
