import type { PlanLimits } from '@/lib/plans';

// AAC in mp4 plays on every phone; webm/opus does not play on older iPhones, so it is the fallback.
const RECORD_PREFERENCE = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'] as const;

/** MIME types the server accepts (matches the bucket allowlist and recording_ext in SQL). */
export const ACCEPTED_MIME = [
  'audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/ogg',
] as const;

export const ACCEPT_ATTR = '.m4a,.mp3,.wav,.webm,audio/*';

/** First recording format the browser supports, most widely playable first. */
export function pickMimeType(isSupported: (t: string) => boolean): string | null {
  return RECORD_PREFERENCE.find((t) => isSupported(t)) ?? null;
}

export function baseMime(t: string): string {
  return t.split(';')[0].trim().toLowerCase();
}

export type RecordingProblem = 'too_large' | 'too_long' | 'unsupported_format' | 'empty';

export function validateRecording(
  r: { sizeBytes: number; durationSec: number; mime: string },
  limits: PlanLimits,
): RecordingProblem | null {
  if (!(ACCEPTED_MIME as readonly string[]).includes(baseMime(r.mime))) return 'unsupported_format';
  if (r.sizeBytes <= 0 || !(r.durationSec > 0)) return 'empty';
  if (r.sizeBytes > limits.maxRecordingBytes) return 'too_large';
  if (r.durationSec > limits.maxRecordingSec) return 'too_long';
  return null;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
