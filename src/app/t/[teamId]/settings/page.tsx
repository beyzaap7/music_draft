import { notFound } from 'next/navigation';
import { getTeamContext } from '@/features/teams/queries';
import { getTeamUsage } from '@/features/teams/usage';
import { RemoveMemberButton } from '@/components/member-actions';
import { createServerClient } from '@/lib/supabase/server';
import { formatMeter, type Meter } from '@/lib/plans';
import { tr } from '@/lib/i18n/tr';

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

function UsageRow({ label, meter, unit }: { label: string; meter: Meter; unit: 'count' | 'bytes' }) {
  const pct = meter.limit ? Math.min(100, Math.round((meter.used / meter.limit) * 100)) : 0;
  return (
    <li data-testid="usage-row" className="flex flex-col gap-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="font-mono">{formatMeter(meter, unit)}</span>
      </div>
      {meter.limit !== null && (
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      )}
    </li>
  );
}

export default async function SettingsPage({ params }: PageProps<'/t/[teamId]/settings'>) {
  const { teamId } = await params;
  const ctx = await getTeamContext(teamId);
  if (!ctx) notFound();
  const supabase = await createServerClient();
  const [usage, { data: members }] = await Promise.all([
    getTeamUsage(teamId),
    supabase.from('team_members').select('user_id, role, role_label').eq('team_id', teamId).order('joined_at'),
  ]);
  if (!usage) notFound();
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from('profiles').select('id, display_name').in('id', ids)
    : { data: [] as { id: string; display_name: string | null }[] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.display_name ?? '']));

  const heading = 'font-heading text-lg font-semibold';
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <h2 className="font-heading text-xl font-semibold">{tr.settings.title}</h2>

      <section aria-labelledby="plan-h" className="flex flex-col gap-2">
        <h3 id="plan-h" className={heading}>
          {tr.settings.plan}
        </h3>
        <p data-testid="plan-name">{tr.settings.plans[usage.plan]}</p>
        {usage.plan === 'free' && (
          <p className="text-sm text-muted-foreground">
            {tr.limit.pro}{' '}
            {CONTACT && (
              <a href={`mailto:${CONTACT}`} className="text-primary underline-offset-4 hover:underline">
                {tr.limit.contact}
              </a>
            )}
          </p>
        )}
      </section>

      <section aria-labelledby="usage-h" className="flex flex-col gap-3">
        <h3 id="usage-h" className={heading}>
          {tr.settings.usage}
        </h3>
        <ul className="flex flex-col gap-3">
          <UsageRow label={tr.settings.songs} meter={usage.songs} unit="count" />
          <UsageRow label={tr.settings.storage} meter={usage.storage} unit="bytes" />
          <UsageRow label={tr.settings.aiToday} meter={usage.ai} unit="count" />
        </ul>
      </section>

      <section aria-labelledby="members-h" className="flex flex-col gap-2">
        <h3 id="members-h" className={heading}>
          {tr.settings.members}
        </h3>
        <ul className="flex flex-col divide-y rounded-xl border">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex min-h-11 items-center justify-between gap-2 px-3 py-1">
              <span className="truncate text-sm">
                {nameOf.get(m.user_id)}
                {m.role === 'owner' && <span className="ml-2 text-xs text-muted-foreground">{tr.team.owner}</span>}
                {m.role_label && <span className="ml-2 text-xs text-muted-foreground">{m.role_label}</span>}
              </span>
              {ctx.isOwner && m.role !== 'owner' && (
                <RemoveMemberButton
                  teamId={teamId}
                  userId={m.user_id}
                  className="min-h-11 rounded-lg px-3 text-sm text-destructive hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 outline-none disabled:opacity-50"
                />
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="data-h" className="flex flex-col gap-2">
        <h3 id="data-h" className={heading}>
          {tr.settings.data}
        </h3>
        <p className="text-sm text-muted-foreground">{tr.ai.trainingNotice}</p>
      </section>
    </div>
  );
}
