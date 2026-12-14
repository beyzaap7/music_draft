'use client';

import { useTransition } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { deleteSection, moveSection } from '@/features/songs/actions';
import type { SectionDetail } from '@/features/songs/queries';
import { AutosaveField } from '@/components/songs/autosave-field';
import { Button } from '@/components/ui/button';
import { MELODY_RANGES, RHYTHM_DENSITIES } from '@/lib/field-rules';
import { tr } from '@/lib/i18n/tr';

export type SectionRowProps = {
  section: SectionDetail;
  isFirst: boolean;
  isLast: boolean;
  canDelete: boolean;
  lyrics?: React.ReactNode;
  chordFit?: React.ReactNode;
  recordings?: React.ReactNode;
};

/** One section: name, chords (autosaved), lyric ideas and recordings slots, reorder and delete controls. */
export function SectionRow({ section, isFirst, isLast, canDelete, lyrics, chordFit, recordings }: SectionRowProps) {
  const [pending, startTransition] = useTransition();
  const name = section.label || tr.sections.kinds[section.kind] || section.kind;

  function remove() {
    if (!window.confirm(tr.sections.confirmDelete)) return;
    startTransition(async () => {
      await deleteSection(section.id);
    });
  }

  return (
    <li data-testid="section-row" className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-[12rem_1fr_1.5fr]">
      <div className="flex flex-col gap-2">
        <h3 className="font-heading text-lg font-semibold">{name}</h3>
        <AutosaveField table="sections" id={section.id} field="label" value={section.label ?? ''} label={tr.sections.labelLabel} />
        <div className="grid grid-cols-2 gap-2">
          <AutosaveField
            table="sections"
            id={section.id}
            field="melody_range"
            value={section.melody_range ?? ''}
            label={tr.theory.melodyRange}
            variant="select"
            options={[{ value: '', label: tr.theory.unset }, ...MELODY_RANGES.map((v) => ({ value: v, label: tr.theory.ranges[v] }))]}
          />
          <AutosaveField
            table="sections"
            id={section.id}
            field="rhythm_density"
            value={section.rhythm_density ?? ''}
            label={tr.theory.rhythmDensity}
            variant="select"
            options={[{ value: '', label: tr.theory.unset }, ...RHYTHM_DENSITIES.map((v) => ({ value: v, label: tr.theory.densities[v] }))]}
          />
        </div>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.sections.moveUp} disabled={isFirst || pending}
            onClick={() => startTransition(async () => void (await moveSection(section.id, -1)))}>
            <ArrowUp aria-hidden className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.sections.moveDown} disabled={isLast || pending}
            onClick={() => startTransition(async () => void (await moveSection(section.id, 1)))}>
            <ArrowDown aria-hidden className="size-4" />
          </Button>
          {canDelete && (
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={tr.sections.delete} disabled={pending} onClick={remove}>
              <Trash2 aria-hidden className="size-4" />
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <AutosaveField table="sections" id={section.id} field="chords" value={section.chords} label={tr.sections.chordsLabel} variant="textarea" className="font-mono" />
        {chordFit}
      </div>
      <div>{lyrics}</div>
      {recordings && <div className="md:col-span-3">{recordings}</div>}
    </li>
  );
}
