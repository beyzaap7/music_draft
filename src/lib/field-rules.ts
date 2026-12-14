import { tr } from '@/lib/i18n/tr';

export type EditableTable = 'songs' | 'sections' | 'lyric_ideas';
export type FieldValue = string | number | null;
export type FieldResult = { ok: true; value: FieldValue } | { ok: false; error: string };

type Rule = (raw: string) => FieldResult;

const ok = (value: FieldValue): FieldResult => ({ ok: true, value });
const fail = (error: string): FieldResult => ({ ok: false, error });

/** Trimmed text; empty → null when optional, error when required. Limits mirror the DB checks. */
const text =
  (max: number, required: boolean): Rule =>
  (raw) => {
    const v = raw.trim();
    if (!v) return required ? fail(tr.fields.required) : ok(null);
    return v.length > max ? fail(tr.fields.tooLong(max)) : ok(v);
  };

const intRange =
  (min: number, max: number, error: string, optional: boolean): Rule =>
  (raw) => {
    const v = raw.trim();
    if (!v) return optional ? ok(null) : fail(error);
    if (!/^\d+$/.test(v)) return fail(error);
    const n = Number(v);
    return n >= min && n <= max ? ok(n) : fail(error);
  };

const oneOf =
  (values: readonly string[]): Rule =>
  (raw) =>
    values.includes(raw) ? ok(raw) : fail(tr.fields.invalid);

/** Like oneOf, but '' unsets the field (null). */
const optionalOneOf =
  (values: readonly string[]): Rule =>
  (raw) =>
    raw === '' ? ok(null) : oneOf(values)(raw);

export const SONG_STATUSES = ['idea', 'demo', 'ready'] as const;
export const SECTION_KINDS = ['intro', 'verse', 'pre_chorus', 'chorus', 'bridge', 'outro', 'custom'] as const;
export const MELODY_RANGES = ['narrow', 'medium', 'wide'] as const;
export const RHYTHM_DENSITIES = ['sparse', 'medium', 'dense'] as const;

const RULES: Record<EditableTable, Record<string, Rule>> = {
  songs: {
    title: text(80, true),
    key: text(12, false),
    bpm: intRange(20, 300, tr.fields.bpmRange, true),
    status: oneOf(SONG_STATUSES),
  },
  sections: {
    kind: oneOf(SECTION_KINDS),
    label: text(40, false),
    // Chords are free text: kept exactly as typed.
    chords: (raw) => (raw.length > 500 ? fail(tr.fields.tooLong(500)) : ok(raw)),
    bars_per_chord: intRange(1, 8, tr.fields.invalid, false),
    melody_range: optionalOneOf(MELODY_RANGES),
    rhythm_density: optionalOneOf(RHYTHM_DENSITIES),
  },
  lyric_ideas: {
    body: (raw) => {
      if (!raw.trim()) return fail(tr.fields.required);
      return raw.length > 4000 ? fail(tr.fields.tooLong(4000)) : ok(raw);
    },
  },
};

/** Validates one user-editable field; fields outside the allowlist are rejected. */
export function validateField(table: EditableTable, field: string, raw: string): FieldResult {
  const rule = Object.hasOwn(RULES[table] ?? {}, field) ? RULES[table][field] : undefined;
  return rule ? rule(raw) : fail(tr.fields.invalid);
}
