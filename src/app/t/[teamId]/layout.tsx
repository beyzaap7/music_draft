import { notFound } from 'next/navigation';
import { AppSidebar } from '@/components/app-sidebar';
import { MemberList } from '@/components/member-list';
import { ActivityFeed } from '@/components/activity-feed';
import { RealtimeRefresher } from '@/features/realtime/realtime-refresher';
import { getTeamContext } from '@/features/teams/queries';
import { listSongs } from '@/features/songs/queries';
import { SongTabs } from '@/components/songs/song-tabs';
import { PLAN_LIMITS, type Plan } from '@/lib/plans';

export default async function TeamLayout({ children, params }: LayoutProps<'/t/[teamId]'>) {
  const { teamId } = await params;
  const ctx = await getTeamContext(teamId);
  if (!ctx) notFound();
  const songs = await listSongs(teamId);
  const limit = PLAN_LIMITS[(ctx.team.plan as Plan) in PLAN_LIMITS ? (ctx.team.plan as Plan) : 'free'].songs;

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <RealtimeRefresher teamId={teamId} />
      <AppSidebar ctx={ctx} members={<MemberList ctx={ctx} />} activity={<ActivityFeed teamId={teamId} />} />
      <main className="flex-1 p-6">
        <SongTabs teamId={teamId} songs={songs} limit={limit} />
        {children}
      </main>
    </div>
  );
}
