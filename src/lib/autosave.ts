export type AutosavePhase = 'idle' | 'dirty' | 'saving' | 'conflict' | 'error' | 'gone';

export type AutosaveState = {
  /** Last value known to be on the server; the next save only applies if the server still has it. */
  base: string;
  draft: string;
  phase: AutosavePhase;
  theirs?: string;
  by?: string | null;
  /** Server's normalized form of the last saved value (e.g. trimmed); echoes of it are not external changes. */
  server?: string;
};

export type AutosaveAction =
  | { type: 'edit'; value: string }
  | { type: 'saveStart' }
  | { type: 'saved'; value: string; server?: string }
  | { type: 'conflict'; current: string; by: string | null }
  | { type: 'error' }
  | { type: 'gone' }
  | { type: 'external'; value: string }
  | { type: 'takeTheirs' }
  | { type: 'keepMine' };

export const initialAutosave = (value: string): AutosaveState => ({ base: value, draft: value, phase: 'idle' });

export function autosaveReducer(s: AutosaveState, a: AutosaveAction): AutosaveState {
  switch (a.type) {
    case 'edit':
      if (s.phase === 'saving' || s.phase === 'conflict' || s.phase === 'gone') return { ...s, draft: a.value };
      return { ...s, draft: a.value, phase: a.value === s.base ? 'idle' : 'dirty' };
    case 'saveStart':
      return { ...s, phase: 'saving' };
    case 'saved':
      return { base: a.value, draft: s.draft, phase: s.draft === a.value ? 'idle' : 'dirty', server: a.server };
    case 'conflict':
      return { ...s, phase: 'conflict', theirs: a.current, by: a.by };
    case 'error':
      return { ...s, phase: 'error' };
    case 'gone':
      return { ...s, phase: 'gone' };
    case 'external':
      if (s.phase !== 'idle' || a.value === s.server) return s;
      return { base: a.value, draft: a.value, phase: 'idle' };
    case 'takeTheirs':
      return initialAutosave(s.theirs ?? s.base);
    case 'keepMine':
      return { base: s.theirs ?? s.base, draft: s.draft, phase: 'dirty' };
  }
}
