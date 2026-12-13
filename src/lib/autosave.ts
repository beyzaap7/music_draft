export type AutosavePhase = 'idle' | 'dirty' | 'saving' | 'conflict' | 'error';

export type AutosaveState = {
  /** Last value known to be on the server; the next save only applies if the server still has it. */
  base: string;
  draft: string;
  phase: AutosavePhase;
  theirs?: string;
  by?: string | null;
};

export type AutosaveAction =
  | { type: 'edit'; value: string }
  | { type: 'saveStart' }
  | { type: 'saved'; value: string }
  | { type: 'conflict'; current: string; by: string | null }
  | { type: 'error' }
  | { type: 'external'; value: string }
  | { type: 'takeTheirs' }
  | { type: 'keepMine' };

export const initialAutosave = (value: string): AutosaveState => ({ base: value, draft: value, phase: 'idle' });

export function autosaveReducer(s: AutosaveState, a: AutosaveAction): AutosaveState {
  switch (a.type) {
    case 'edit':
      if (s.phase === 'saving' || s.phase === 'conflict') return { ...s, draft: a.value };
      return { ...s, draft: a.value, phase: a.value === s.base ? 'idle' : 'dirty' };
    case 'saveStart':
      return { ...s, phase: 'saving' };
    case 'saved':
      return { base: a.value, draft: s.draft, phase: s.draft === a.value ? 'idle' : 'dirty' };
    case 'conflict':
      return { ...s, phase: 'conflict', theirs: a.current, by: a.by };
    case 'error':
      return { ...s, phase: 'error' };
    case 'external':
      return s.phase === 'idle' ? { base: a.value, draft: a.value, phase: 'idle' } : s;
    case 'takeTheirs':
      return initialAutosave(s.theirs ?? s.base);
    case 'keepMine':
      return { base: s.theirs ?? s.base, draft: s.draft, phase: 'dirty' };
  }
}
