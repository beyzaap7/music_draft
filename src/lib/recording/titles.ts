import { tr } from '@/lib/i18n/tr';

/** Titles by recording id; "Kayıt n" follows creation order, independent of which one is selected. */
export function recordingTitles(recordings: { id: string; label: string | null; created_at: string }[]): Map<string, string> {
  const oldestFirst = [...recordings].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return new Map(oldestFirst.map((r, i) => [r.id, r.label || tr.recordings.untitled(i + 1)]));
}
