import type { ReactNode } from 'react';
import Link from 'next/link';
import { LogOut, Settings, Trash2 } from 'lucide-react';
import { signOut } from '@/features/auth/actions';
import { TeamSwitcher } from '@/components/team-switcher';
import type { TeamContext } from '@/features/teams/queries';
import { tr } from '@/lib/i18n/tr';

/** Dark side panel: team name, switcher, members and activity slots, settings link, trash link (owner), sign out. */
export function AppSidebar({ ctx, members, activity }: { ctx: TeamContext; members?: ReactNode; activity?: ReactNode }) {
  return (
    <aside
      data-testid="sidebar"
      className="flex w-full shrink-0 flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:min-h-screen md:w-72"
    >
      <div className="flex flex-col gap-1 px-3">
        <span className="text-xs uppercase tracking-wide text-sidebar-foreground/70">{tr.team.team}</span>
        <h1 data-testid="team-name" className="font-heading text-xl font-semibold">
          {ctx.team.name}
        </h1>
      </div>
      <TeamSwitcher currentId={ctx.team.id} teams={ctx.teams} />
      {members && <div>{members}</div>}
      {activity && <div className="flex-1">{activity}</div>}
      <Link
        href={`/t/${ctx.team.id}/settings`}
        className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
      >
        <Settings aria-hidden className="size-4" />
        {tr.settings.link}
      </Link>
      {ctx.isOwner && (
        <Link
          href={`/t/${ctx.team.id}/trash`}
          className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
        >
          <Trash2 aria-hidden className="size-4" />
          {tr.trash.title}
        </Link>
      )}
      <form action={signOut} className="mt-auto">
        <button
          type="submit"
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
        >
          <LogOut aria-hidden className="size-4" />
          {tr.auth.signOut}
        </button>
      </form>
    </aside>
  );
}
