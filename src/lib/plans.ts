import { tr } from '@/lib/i18n/tr';

export type Plan = 'free' | 'pro';

export type PlanLimits = {
  /** Max non-deleted songs per team; null = unlimited. */
  songs: number | null;
  /** Max total recording storage per team in bytes; null = unlimited. */
  storageBytes: number | null;
  /** Successful AI suggestions per team per day (Europe/Berlin). */
  aiPerDay: number;
  maxRecordingBytes: number;
  maxRecordingSec: number;
};

const MB = 1024 * 1024;

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: { songs: 3, storageBytes: 500 * MB, aiPerDay: 10, maxRecordingBytes: 25 * MB, maxRecordingSec: 600 },
  pro: { songs: null, storageBytes: null, aiPerDay: 100, maxRecordingBytes: 25 * MB, maxRecordingSec: 600 },
};

/** Usage against a limit; limit null = unlimited. */
export type Meter = { used: number; limit: number | null };

const mb = (bytes: number, fixed: boolean) => {
  const v = bytes / MB;
  return `${fixed || !Number.isInteger(v) ? v.toFixed(1) : v} MB`;
};

/** "2/3", "12.4 MB / 500 MB", "5 / sınırsız". */
export function formatMeter(m: Meter, unit: 'count' | 'bytes'): string {
  if (unit === 'count') return m.limit === null ? `${m.used} / ${tr.settings.unlimited}` : `${m.used}/${m.limit}`;
  return `${mb(m.used, true)} / ${m.limit === null ? tr.settings.unlimited : mb(m.limit, false)}`;
}
