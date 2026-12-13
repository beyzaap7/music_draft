import { autosaveReducer, initialAutosave, type AutosaveState } from '@/lib/autosave';

const idle = initialAutosave('Am F');

test('edit marks the field dirty, editing back to base returns to idle', () => {
  const dirty = autosaveReducer(idle, { type: 'edit', value: 'Am F C' });
  expect(dirty).toMatchObject({ base: 'Am F', draft: 'Am F C', phase: 'dirty' });
  expect(autosaveReducer(dirty, { type: 'edit', value: 'Am F' }).phase).toBe('idle');
});

test('external value replaces base and draft only while idle', () => {
  expect(autosaveReducer(idle, { type: 'external', value: 'Em' })).toMatchObject({ base: 'Em', draft: 'Em', phase: 'idle' });
  const dirty = autosaveReducer(idle, { type: 'edit', value: 'Dm' });
  expect(autosaveReducer(dirty, { type: 'external', value: 'Em' })).toEqual(dirty);
});

test('saved value becomes base; typing during save stays dirty', () => {
  let s: AutosaveState = autosaveReducer(idle, { type: 'edit', value: 'Dm' });
  s = autosaveReducer(s, { type: 'saveStart' });
  expect(s.phase).toBe('saving');
  const done = autosaveReducer(s, { type: 'saved', value: 'Dm' });
  expect(done).toMatchObject({ base: 'Dm', draft: 'Dm', phase: 'idle' });
  const typedMore = autosaveReducer(autosaveReducer(s, { type: 'edit', value: 'Dm G' }), { type: 'saved', value: 'Dm' });
  expect(typedMore).toMatchObject({ base: 'Dm', draft: 'Dm G', phase: 'dirty' });
});

test('conflict keeps the draft and records theirs and who', () => {
  const s = autosaveReducer(autosaveReducer(idle, { type: 'edit', value: 'Dm' }), { type: 'conflict', current: 'Em', by: 'Deniz' });
  expect(s).toMatchObject({ base: 'Am F', draft: 'Dm', phase: 'conflict', theirs: 'Em', by: 'Deniz' });
});

test('takeTheirs adopts the other value', () => {
  const c = autosaveReducer(autosaveReducer(idle, { type: 'edit', value: 'Dm' }), { type: 'conflict', current: 'Em', by: 'Deniz' });
  const s = autosaveReducer(c, { type: 'takeTheirs' });
  expect(s).toEqual({ base: 'Em', draft: 'Em', phase: 'idle' });
});

test('keepMine compares the next save against their value', () => {
  const c = autosaveReducer(autosaveReducer(idle, { type: 'edit', value: 'Dm' }), { type: 'conflict', current: 'Em', by: 'Deniz' });
  expect(autosaveReducer(c, { type: 'keepMine' })).toEqual({ base: 'Em', draft: 'Dm', phase: 'dirty' });
});

test('error keeps the draft', () => {
  const s = autosaveReducer(autosaveReducer(idle, { type: 'edit', value: 'Dm' }), { type: 'error' });
  expect(s).toMatchObject({ draft: 'Dm', phase: 'error' });
});

test('own save echoed back normalized does not eat the trailing space being typed', () => {
  let s = autosaveReducer(initialAutosave('Benim'), { type: 'edit', value: 'Benim ' });
  s = autosaveReducer(s, { type: 'saveStart' });
  s = autosaveReducer(s, { type: 'saved', value: 'Benim ', server: 'Benim' });
  expect(autosaveReducer(s, { type: 'external', value: 'Benim' }).draft).toBe('Benim ');
  expect(autosaveReducer(s, { type: 'external', value: 'Başka' })).toMatchObject({ draft: 'Başka', phase: 'idle' });
});

test('gone keeps the draft and stops in a terminal phase', () => {
  const s = autosaveReducer(autosaveReducer(idle, { type: 'edit', value: 'Dm' }), { type: 'gone' });
  expect(s).toMatchObject({ draft: 'Dm', phase: 'gone' });
  expect(autosaveReducer(s, { type: 'external', value: 'X' }).draft).toBe('Dm');
});
