'use client';

import { useId, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { applyChords } from '@/features/songs/actions';
import type { SectionDetail, SongDetail } from '@/features/songs/queries';
import { ChordFitLine } from '@/components/theory/chord-fit-line';
import { ListenButton } from '@/components/theory/listen-button';
import { AiExplain } from '@/components/theory/ai-explain';
import { LimitDialog } from '@/components/songs/limit-dialog';
import { Button } from '@/components/ui/button';
import { analyzeSong, contrastInput, defaultPair, estimateNote, sectionSuggestions, tokenViews, toSectionInput } from '@/lib/theory/analyze';
import { applySuggestion } from '@/lib/theory/apply';
import { toTimeline } from '@/lib/theory/chords';
import { contrastScore, type Contrast } from '@/lib/theory/contrast';
import { keyLabel } from '@/lib/theory/keys';
import { canSuggestFrom, type Suggestion } from '@/lib/theory/suggest';
import { tr } from '@/lib/i18n/tr';

function ContrastLine({ c, parts }: { c: Contrast; parts?: boolean }) {
  if (c.score === null) return <p className="text-sm text-muted-foreground">{tr.theory.contrastNeedsChords}</p>;
  return (
    <div className="text-sm">
      <p className="font-medium">
        {tr.theory.contrast}: {c.score} ({tr.theory.contrastLevels[c.level!]})
      </p>
      {parts && (
        <ul className="text-muted-foreground">
          {(['chords', 'range', 'rhythm'] as const).map((k) =>
            c.parts[k] === null ? null : (
              <li key={k}>
                {tr.theory.contrastParts[k]}: {Math.round(c.parts[k]! * 100)}%
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/** Harmony assistant: key, contrast, suggestions with listen and apply. */
export function HarmonyAssistant({
  teamId,
  song,
  sections,
  aiEnabled,
  aiLimit,
}: {
  teamId: string;
  song: SongDetail['song'];
  sections: SectionDetail[];
  aiEnabled: boolean;
  aiLimit: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const inputs = useMemo(() => sections.map(toSectionInput), [sections]);
  const analysis = useMemo(() => analyzeSong(song.key, inputs), [song.key, inputs]);
  const defaults = defaultPair(inputs);
  const [targetSel, setTargetSel] = useState<string | null>(null);
  const [compareSel, setCompareSel] = useState<string | null | undefined>(undefined);
  const targetSelectId = useId();
  const compareSelectId = useId();
  const styleId = useId();
  const [style, setStyle] = useState('');
  const [limitOpen, setLimitOpen] = useState(false);

  if (inputs.length === 0) return null;

  const byId = (id: string | null | undefined) => (id ? inputs.find((s) => s.id === id) : undefined);
  const target = byId(targetSel) ?? byId(defaults.targetId)!;
  // undefined = not chosen yet (use default); null = explicitly none.
  const compareChosen = compareSel === undefined ? defaults.compareId : compareSel;
  const { compare, suggestions } = sectionSuggestions(inputs, analysis.key, target.id, compareChosen ?? null)!;

  const { userKey, userKeyInvalid } = analysis;
  const note = estimateNote(analysis);
  const estimateLine =
    note?.kind === 'unsure'
      ? tr.theory.estimateUnsure
      : note?.kind === 'estimate'
        ? tr.theory.estimate(note.label)
        : note?.kind === 'differs'
          ? tr.theory.estimateDiffers(note.label)
          : null;

  function apply(s: Suggestion) {
    startTransition(async () => {
      const res = await applySuggestion({ id: target.id, chords: target.chords, barsPerChord: target.barsPerChord }, s, applyChords);
      if (res === 'applied') toast(tr.theory.applied);
      else if (res === 'conflict' || res === 'gone') toast(tr.theory.applyConflict);
      else toast(tr.errors.generic);
      router.refresh();
    });
  }

  const kindTitle = (s: Suggestion) =>
    s.kind === 'parallelColor'
      ? analysis.key?.mode === 'minor'
        ? tr.theory.kinds.parallelColorMinor
        : tr.theory.kinds.parallelColorMajor
      : tr.theory.kinds[s.kind];

  return (
    <aside aria-label={tr.theory.title} className="flex flex-col gap-4 self-start rounded-xl border bg-card p-4 lg:sticky lg:top-4">
      <h2 className="font-heading text-lg font-semibold">{tr.theory.title}</h2>

      <div className="flex flex-col gap-1 text-sm">
        <p>{userKey ? tr.theory.keyGiven(keyLabel(userKey)) : userKeyInvalid ? tr.theory.keyInvalid(song.key ?? '') : tr.theory.noKey}</p>
        {estimateLine && <p className="text-muted-foreground">{estimateLine}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={targetSelectId} className="text-xs font-medium text-muted-foreground">
            {tr.theory.target}
          </label>
          <select id={targetSelectId} value={target.id} onChange={(e) => setTargetSel(e.target.value)} className="h-11 rounded-lg border border-input bg-background px-2">
            {inputs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={compareSelectId} className="text-xs font-medium text-muted-foreground">
            {tr.theory.compare}
          </label>
          <select
            id={compareSelectId}
            value={compare?.id ?? ''}
            onChange={(e) => setCompareSel(e.target.value || null)}
            className="h-11 rounded-lg border border-input bg-background px-2"
          >
            <option value="">{tr.theory.unset}</option>
            {inputs
              .filter((s) => s.id !== target.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {compare && <ContrastLine c={contrastScore(contrastInput(target), contrastInput(compare))} parts />}

      <div className="flex flex-col gap-2">
        <ChordFitLine tokens={analysis.tokens[target.id] ?? []} />
        <div>
          <ListenButton timeline={toTimeline(target.chords, target.barsPerChord)} bpm={song.bpm} />
        </div>
      </div>

      {aiEnabled && suggestions.length > 0 && (
        <div className="rounded-lg border p-3">
          <AiExplain
            key={`${target.id}:${compare?.id ?? ''}:${suggestions[0].kind}:${suggestions[0].chordsText}`}
            teamId={teamId}
            songId={song.id}
            sectionId={target.id}
            compareId={compare?.id ?? null}
            kind={suggestions[0].kind}
            chordsText={suggestions[0].chordsText}
            style={style}
            label={tr.ai.styleSubmit}
            disabled={!style.trim()}
            onLimit={() => setLimitOpen(true)}
          >
            <label htmlFor={styleId} className="text-xs font-medium text-muted-foreground">
              {tr.ai.style}
            </label>
            <input
              id={styleId}
              value={style}
              maxLength={60}
              placeholder={tr.ai.stylePlaceholder}
              onChange={(e) => setStyle(e.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-background px-2"
            />
            <p className="text-xs text-muted-foreground">{tr.ai.styleFor(kindTitle(suggestions[0]))}</p>
          </AiExplain>
        </div>
      )}

      {suggestions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{canSuggestFrom(target.chords) ? tr.theory.noSuggestions : tr.theory.suggestionsBlocked}</p>
      ) : (
        suggestions.map((s) => (
          <article key={s.kind} className="flex flex-col gap-2 rounded-lg border p-3">
            <h3 className="font-medium">{kindTitle(s)}</h3>
            <ChordFitLine tokens={tokenViews(s.chordsText, analysis.key)} />
            {compare && <ContrastLine c={contrastScore(contrastInput(target, s.chordsText), contrastInput(compare))} />}
            <div className="flex flex-wrap gap-2">
              <ListenButton timeline={toTimeline(s.chordsText, s.barsPerChord)} bpm={song.bpm} />
              <Button type="button" className="h-11" disabled={pending} onClick={() => apply(s)}>
                {tr.theory.apply}
              </Button>
            </div>
            {aiEnabled && (
              <AiExplain
                key={`${target.id}:${compare?.id ?? ''}:${s.kind}:${s.chordsText}`}
                teamId={teamId}
                songId={song.id}
                sectionId={target.id}
                compareId={compare?.id ?? null}
                kind={s.kind}
                chordsText={s.chordsText}
                style={style}
                onLimit={() => setLimitOpen(true)}
              />
            )}
          </article>
        ))
      )}

      {suggestions.length > 0 && <p className="text-xs text-muted-foreground">{aiEnabled ? tr.ai.trainingNotice : tr.ai.off}</p>}
      <LimitDialog open={limitOpen} onClose={() => setLimitOpen(false)} reason="ai" limit={aiLimit} />
    </aside>
  );
}
