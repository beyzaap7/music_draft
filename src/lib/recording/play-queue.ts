export type QueueItem = { sectionId: string; name: string } & ({ url: string; recordingId: string } | { url: null });

type QueueSection = { id: string; name: string; recordings: { id: string; url: string; is_selected: boolean }[] };

/** One item per section, in order; a section plays only its selected recording. */
export function buildPlayQueue(sections: QueueSection[]): QueueItem[] {
  return sections.map((s) => {
    const selected = s.recordings.find((r) => r.is_selected);
    return selected
      ? { sectionId: s.id, name: s.name, url: selected.url, recordingId: selected.id }
      : { sectionId: s.id, name: s.name, url: null };
  });
}

/** Index of the first playable item at or after `from`, or -1. */
export function nextPlayable(queue: QueueItem[], from: number): number {
  for (let i = Math.max(0, from); i < queue.length; i++) if (queue[i].url) return i;
  return -1;
}
