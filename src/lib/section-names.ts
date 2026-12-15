import { tr } from '@/lib/i18n/tr';

type Named = { kind: string; label: string | null };

/** Display names in song order: the stored label, else the kind; repeated kinds are numbered ("Verse 1", "Verse 2"). */
export function sectionNames(sections: Named[]): string[] {
  const total = new Map<string, number>();
  for (const s of sections) if (!s.label) total.set(s.kind, (total.get(s.kind) ?? 0) + 1);
  const seen = new Map<string, number>();
  return sections.map((s) => {
    if (s.label) return s.label;
    const name = tr.sections.kinds[s.kind] ?? s.kind;
    if (total.get(s.kind) === 1) return name;
    const n = (seen.get(s.kind) ?? 0) + 1;
    seen.set(s.kind, n);
    return `${name} ${n}`;
  });
}
