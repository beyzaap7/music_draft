'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveField } from '@/features/songs/actions';
import { type AutosaveAction, autosaveReducer, initialAutosave } from '@/lib/autosave';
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
  const router = useRouter();
  // Latest state, kept in step synchronously so a save can still run after this field unmounts.
  const state = useRef(s);
  useLayoutEffect(() => {
    state.current = s;
  });
  const inflight = useRef(false);
  const again = useRef(false);
  const inputId = useId();

  const act = useCallback((a: AutosaveAction) => {
    state.current = autosaveReducer(state.current, a);
    dispatch(a);
  }, []);

  useEffect(() => act({ type: 'external', value }), [value, act]);

  const save = useCallback(async () => {
    if (inflight.current) {
      // Typed more while a save is on its way: send the rest right after it.
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      do {
        again.current = false;
        const cur = state.current;
        if (cur.phase !== 'dirty' && cur.phase !== 'error') break;
        const v = validateField(table, field, cur.draft);
        if (!v.ok) {
          setInvalid(v.error);
          break;
        }
        setInvalid(null);
        const sent = cur.draft;
        act({ type: 'saveStart' });
        try {
          const res = await saveField({ table, id, field, expected: cur.base, next: sent });
          if (res.status === 'saved') act({ type: 'saved', value: sent, server: res.value });
          else if (res.status === 'conflict') act({ type: 'conflict', current: res.current, by: res.by });
          else if (res.status === 'gone') {
            act({ type: 'gone' });
            router.refresh();
          } else if (res.message) {
            setInvalid(res.message);
            act({ type: 'saved', value: cur.base });
          } else act({ type: 'error' });
        } catch {
          act({ type: 'error' });
        }
      } while (again.current);
    } finally {
      inflight.current = false;
    }
  }, [table, id, field, act, router]);

  // Debounced save while dirty; slower retry after a failed save.
  useEffect(() => {
    if (invalid) return;
    if (s.phase !== 'dirty' && s.phase !== 'error') return;
    const delay = s.phase === 'error' ? RETRY_MS : variant === 'select' ? 0 : DEBOUNCE_MS;
    const t = setTimeout(save, delay);
    return () => clearTimeout(t);
  }, [s.draft, s.phase, invalid, variant, save]);

  // Leaving the page (client navigation, closing an editor): send what is still unsaved.
  useEffect(() => () => void save(), [save]);

  // Warn before closing the tab with unsaved text.
  useEffect(() => {
    if (s.phase === 'idle' || s.phase === 'gone') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [s.phase]);

  function onChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    setInvalid(null);
    act({ type: 'edit', value: e.target.value });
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
        <ConflictNotice by={s.by ?? null} onTakeTheirs={() => act({ type: 'takeTheirs' })} onKeepMine={() => act({ type: 'keepMine' })} />
      )}
      {s.phase === 'gone' && (
        <p role="alert" className="text-sm text-destructive">
          {tr.conflict.gone}
        </p>
      )}
    </div>
  );
}
