'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { saveField } from '@/features/songs/actions';
import { autosaveReducer, initialAutosave } from '@/lib/autosave';
import { type EditableTable, validateField } from '@/lib/field-rules';
import { ConflictNotice } from '@/components/songs/conflict-notice';
import { tr } from '@/lib/i18n/tr';
import { cn } from '@/lib/utils';

const DEBOUNCE_MS = 1000;
const RETRY_MS = 3000;

type Props = {
  table: EditableTable;
  id: string;
  field: string;
  /** Current server value as text ('' for null). */
  value: string;
  label: string;
  hideLabel?: boolean;
  variant?: 'input' | 'textarea' | 'select';
  options?: { value: string; label: string }[];
  inputMode?: 'numeric' | 'text';
  disabled?: boolean;
  className?: string;
};

/**
 * Text/select field that saves itself ~1 s after typing stops (immediately on blur or select change).
 * A save only applies if nobody changed the field meanwhile; otherwise the user picks theirs or mine.
 */
export function AutosaveField({ table, id, field, value, label, hideLabel, variant = 'input', options, inputMode, disabled, className }: Props) {
  const [s, dispatch] = useReducer(autosaveReducer, value, initialAutosave);
  const [invalid, setInvalid] = useState<string | null>(null);
  const state = useRef(s);
  useLayoutEffect(() => {
    state.current = s;
  });
  const inflight = useRef(false);
  const inputId = useId();

  useEffect(() => dispatch({ type: 'external', value }), [value]);

  const save = useCallback(async () => {
    const cur = state.current;
    if (inflight.current || (cur.phase !== 'dirty' && cur.phase !== 'error')) return;
    const v = validateField(table, field, cur.draft);
    if (!v.ok) {
      setInvalid(v.error);
      return;
    }
    setInvalid(null);
    inflight.current = true;
    const sent = cur.draft;
    dispatch({ type: 'saveStart' });
    try {
      const res = await saveField({ table, id, field, expected: cur.base, next: sent });
      if (res.status === 'saved') dispatch({ type: 'saved', value: sent });
      else if (res.status === 'conflict') dispatch({ type: 'conflict', current: res.current, by: res.by });
      else if (res.message) {
        setInvalid(res.message);
        dispatch({ type: 'saved', value: cur.base });
      } else dispatch({ type: 'error' });
    } catch {
      dispatch({ type: 'error' });
    } finally {
      inflight.current = false;
    }
  }, [table, id, field]);

  // Debounced save while dirty; slower retry after a failed save.
  useEffect(() => {
    if (invalid) return;
    if (s.phase !== 'dirty' && s.phase !== 'error') return;
    const delay = s.phase === 'error' ? RETRY_MS : variant === 'select' ? 0 : DEBOUNCE_MS;
    const t = setTimeout(save, delay);
    return () => clearTimeout(t);
  }, [s.draft, s.phase, invalid, variant, save]);

  // Warn before leaving the page with unsaved text.
  useEffect(() => {
    if (s.phase !== 'dirty' && s.phase !== 'saving' && s.phase !== 'error') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [s.phase]);

  function onChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    setInvalid(null);
    dispatch({ type: 'edit', value: e.target.value });
  }

  const common = {
    id: inputId,
    value: s.draft,
    onChange,
    onBlur: () => void save(),
    disabled,
    'aria-invalid': invalid ? true : undefined,
    className: cn(
      'w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-60',
      variant === 'textarea' ? 'min-h-11 py-2' : 'h-11',
      className,
    ),
  };

  return (
    <div data-phase={invalid ? 'invalid' : s.phase} className="flex flex-col gap-1">
      <label htmlFor={inputId} className={cn('text-xs font-medium text-muted-foreground', hideLabel && 'sr-only')}>
        {label}
      </label>
      {variant === 'textarea' ? (
        <textarea rows={2} {...common} />
      ) : variant === 'select' ? (
        <select {...common}>
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input type="text" inputMode={inputMode} {...common} />
      )}
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {invalid}
        </p>
      )}
      {(s.phase === 'saving' || s.phase === 'error') && (
        <p role="status" className="text-xs text-muted-foreground">
          {s.phase === 'saving' ? tr.conflict.saving : tr.conflict.saveError}
        </p>
      )}
      {s.phase === 'conflict' && (
        <ConflictNotice by={s.by ?? null} onTakeTheirs={() => dispatch({ type: 'takeTheirs' })} onKeepMine={() => dispatch({ type: 'keepMine' })} />
      )}
    </div>
  );
}
