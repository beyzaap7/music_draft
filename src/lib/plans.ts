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
