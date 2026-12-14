'use client';

import { useId, useMemo, useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { addSection } from '@/features/songs/actions';
import type { SectionDetail, SongDetail } from '@/features/songs/queries';
import { SectionRow } from '@/components/songs/section-row';
import { LyricIdeas } from '@/components/songs/lyric-ideas';
import { SectionRecordings } from '@/components/recordings/section-recordings';
import { Button } from '@/components/ui/button';
import { ChordFitLine } from '@/components/theory/chord-fit-line';
import { analyzeSong, type SectionInput } from '@/lib/theory/analyze';
import type { MelodyRange, RhythmDensity } from '@/lib/theory/contrast';
import { SECTION_KINDS } from '@/lib/field-rules';
import { tr } from '@/lib/i18n/tr';

/** Section data in the theory engine's shape. */
export function toSectionInput(s: SectionDetail): SectionInput {
  return {
    id: s.id,
    name: s.label || tr.sections.kinds[s.kind] || s.kind,
    kind: s.kind,
    chords: s.chords,
    barsPerChord: s.bars_per_chord,
    melodyRange: s.melody_range as MelodyRange | null,
    rhythmDensity: s.rhythm_density as RhythmDensity | null,
  };
}

/** Ordered sections of a song plus the "add section" control. */
export function SectionTable({ detail, teamId, userId, isOwner }: { detail: SongDetail; teamId: string; userId: string; isOwner: boolean }) {
  const [kind, setKind] = useState('verse');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selectId = useId();
  const { sections } = detail;
  const analysis = useMemo(() => analyzeSong(detail.song.key, sections.map(toSectionInput)), [detail.song.key, sections]);

  function add() {
    startTransition(async () => {
      const res = await addSection(detail.song.id, kind);
      setError(res.error ?? null);
    });
  }

  return (
    <section className="flex flex-col gap-4">
      {sections.length === 0 && <p className="text-muted-foreground">{tr.sections.empty}</p>}
      <ol className="flex flex-col gap-3">
        {sections.map((s, i) => (
          <SectionRow
            key={s.id}
            section={s}
            isFirst={i === 0}
            isLast={i === sections.length - 1}
            canDelete={isOwner || s.created_by === userId}
            chordFit={<ChordFitLine tokens={analysis.tokens[s.id] ?? []} />}
            lyrics={<LyricIdeas sectionId={s.id} lyrics={s.lyrics} names={detail.names} userId={userId} isOwner={isOwner} />}
            recordings={
              <SectionRecordings
                section={s}
                target={{ teamId, songId: detail.song.id, sectionId: s.id, sectionName: s.label || tr.sections.kinds[s.kind] || s.kind }}
                names={detail.names}
                userId={userId}
                isOwner={isOwner}
                limits={detail.limits}
              />
            }
          />
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={selectId} className="text-xs font-medium text-muted-foreground">
            {tr.sections.kindLabel}
          </label>
          <select id={selectId} value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 rounded-lg border border-input bg-background px-3">
            {SECTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {tr.sections.kinds[k]}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" className="h-11" onClick={add} disabled={pending}>
          <Plus aria-hidden className="size-4" />
          {tr.sections.add}
        </Button>
        {error && (
          <p role="alert" className="w-full text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
