import type { TokenView } from '@/lib/theory/analyze';
import { tr } from '@/lib/i18n/tr';
import { cn } from '@/lib/utils';

/** Chord chips with each chord's fit to the key; fit is spelled out, never colour only. */
export function ChordFitLine({ tokens }: { tokens: TokenView[] }) {
  if (tokens.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={tr.sections.chordsLabel}>
      {tokens.map((t, i) => {
        const label = t.fit ? tr.theory.fit[t.fit] : null;
        return (
          <li
            key={`${i}-${t.raw}`}
            data-testid="chord-chip"
            data-chord={t.raw}
            data-fit={t.fit ?? 'none'}
            title={label ?? undefined}
            className={cn(
              'inline-flex items-baseline gap-1 rounded-md border px-2 py-0.5 font-mono text-sm',
              t.fit === 'foreign' && 'border-warning bg-warning-bg text-warning',
              t.fit === 'unknown' && 'border-dashed text-muted-foreground',
            )}
          >
            <span>{t.raw}</span>
            {t.roman && <span className="text-xs text-muted-foreground">{t.roman}</span>}
            {t.fit === 'foreign' && <span aria-hidden>!</span>}
            {t.fit === 'unknown' && <span aria-hidden>?</span>}
            {label && <span className="sr-only">{label}</span>}
          </li>
        );
      })}
    </ul>
  );
}
