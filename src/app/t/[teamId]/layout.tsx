import { notFound } from 'next/navigation';
import { AppSidebar } from '@/components/app-sidebar';
import { MemberList } from '@/components/member-list';
import { getTeamContext } from '@/features/teams/queries';

export default async function TeamLayout({ children, params }: LayoutProps<'/t/[teamId]'>) {
  const { teamId } = await params;
  const ctx = await getTeamContext(teamId);
  if (!ctx) notFound();

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <AppSidebar ctx={ctx} members={<MemberList ctx={ctx} />} />
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
