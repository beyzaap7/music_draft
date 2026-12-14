import { tr } from '@/lib/i18n/tr';

export type ActivityRow = { verb: string; target: Record<string, unknown> };

/** Turns an activity row into a Turkish sentence. Section falls back to its kind name when unlabeled. */
export function formatActivity(row: ActivityRow, actorName: string): string {
  const t = row.target ?? {};
  const song = String(t.song_title ?? '');
  const kind = String(t.kind ?? '');
  const section = (t.label as string | null | undefined) || tr.sections.kinds[kind] || kind;
  const fn = Object.hasOwn(tr.activity.verbs, row.verb) ? tr.activity.verbs[row.verb] : undefined;
  return fn ? fn(actorName, song, section) : tr.activity.fallback(actorName);
}

const rtf = new Intl.RelativeTimeFormat('tr', { numeric: 'always' });

export function relativeTime(iso: string, now: Date): string {
  const sec = Math.round((Date.parse(iso) - now.getTime()) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return tr.activity.justNow;
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  return rtf.format(Math.round(sec / 86400), 'day');
}
