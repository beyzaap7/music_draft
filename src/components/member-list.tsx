import { createServerClient } from '@/lib/supabase/server';
import { InviteDialog } from '@/components/invite-dialog';
import { RemoveMemberButton, RevokeInviteButton } from '@/components/member-actions';
import type { TeamContext } from '@/features/teams/queries';
import { tr } from '@/lib/i18n/tr';

/** Members of the current team; owner also sees invite controls and pending invites. */
export async function MemberList({ ctx }: { ctx: TeamContext }) {
  const supabase = await createServerClient();
  const teamId = ctx.team.id;

  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase.from('team_members').select('user_id, role, role_label').eq('team_id', teamId).order('joined_at'),
    ctx.isOwner
      ? supabase
          .from('invites')
          .select('id, email')
          .eq('team_id', teamId)
          .is('accepted_at', null)
          .is('revoked_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('created_at')
      : Promise.resolve({ data: [] as { id: string; email: string }[] }),
  ]);

  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from('profiles').select('id, display_name').in('id', ids)
    : { data: [] as { id: string; display_name: string | null }[] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.display_name ?? '']));

  return (
    <section aria-labelledby="members-heading" className="flex flex-col gap-3">
      <h2 id="members-heading" className="px-3 text-xs uppercase tracking-wide text-sidebar-foreground/70">
        {tr.team.members}
      </h2>
      <ul className="flex flex-col">
        {(members ?? []).map((m) => (
          <li key={m.user_id} data-testid="member-row" className="flex min-h-11 items-center justify-between gap-2 px-3">
            <span className="truncate text-sm">
              {nameOf.get(m.user_id)}
              {m.role === 'owner' && <span className="ml-2 text-xs text-sidebar-foreground/70">{tr.team.owner}</span>}
              {m.role_label && <span className="ml-2 text-xs text-sidebar-foreground/70">{m.role_label}</span>}
            </span>
            {ctx.isOwner && m.role !== 'owner' && <RemoveMemberButton teamId={teamId} userId={m.user_id} />}
          </li>
        ))}
      </ul>

      {ctx.isOwner && (
        <>
          <InviteDialog teamId={teamId} />
          {invites && invites.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="px-3 text-xs uppercase tracking-wide text-sidebar-foreground/70">{tr.invite.pending}</h3>
              <ul>
                {invites.map((inv) => (
                  <li key={inv.id} data-testid="pending-invite" className="flex min-h-11 items-center justify-between gap-2 px-3">
                    <span className="truncate text-sm">{inv.email}</span>
                    <RevokeInviteButton inviteId={inv.id} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
