'use client';

import { useId, useMemo, useOptimistic, useState, useTransition } from 'react';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent, type Modifier } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import { addSection, placeSection } from '@/features/songs/actions';
import type { SongDetail } from '@/features/songs/queries';
import { SectionRow } from '@/components/songs/section-row';
import { LyricIdeas } from '@/components/songs/lyric-ideas';
import { SectionRecordings } from '@/components/recordings/section-recordings';
import { Button } from '@/components/ui/button';
import { ChordFitLine } from '@/components/theory/chord-fit-line';
import { analyzeSong, toSectionInput } from '@/lib/theory/analyze';
import { SECTION_KINDS } from '@/lib/field-rules';
import { tr } from '@/lib/i18n/tr';

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** Ordered, draggable sections of a song plus the "add section" control. */
export function SectionTable({ detail, teamId, userId }: { detail: SongDetail; teamId: string; userId: string }) {
  const [kind, setKind] = useState('verse');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selectId = useId();
  const dndId = useId();
  // A dropped section stays in place while the server saves the order.
  const [sections, setOrder] = useOptimistic(detail.sections);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const analysis = useMemo(() => analyzeSong(detail.song.key, sections.map(toSectionInput)), [detail.song.key, sections]);

  function add() {
    startTransition(async () => {
      const res = await addSection(detail.song.id, kind);
      setError(res.error ?? null);
    });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = sections.findIndex((s) => s.id === active.id);
    const to = sections.findIndex((s) => s.id === over.id);
    if (from < 0 || to < 0) return;
    startTransition(async () => {
      setOrder(arrayMove(sections, from, to));
      const res = await placeSection(String(active.id), to);
      setError(res.error ?? null);
    });
  }

  return (
    <section className="flex flex-col gap-4">
      {sections.length === 0 && <p className="text-muted-foreground">{tr.sections.empty}</p>}
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[verticalOnly]}
        onDragEnd={onDragEnd}
        accessibility={{ screenReaderInstructions: { draggable: tr.sections.dragHelp } }}
      >
        <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-3">
            {sections.map((s, i) => (
              <SectionRow
                key={s.id}
                section={s}
                isFirst={i === 0}
                isLast={i === sections.length - 1}
                chordFit={<ChordFitLine tokens={analysis.tokens[s.id] ?? []} />}
                lyrics={<LyricIdeas sectionId={s.id} lyrics={s.lyrics} names={detail.names} userId={userId} />}
                recordings={
                  <SectionRecordings
                    section={s}
                    target={{ teamId, songId: detail.song.id, sectionId: s.id, sectionName: s.name }}
                    names={detail.names}
                    limits={detail.limits}
                  />
                }
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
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
