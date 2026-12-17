import { vi } from 'vitest';
import { runExplain, type ExplainDeps, type ExplainInput } from '@/features/ai/explain';
import type { AiProvider } from '@/lib/ai/provider';
import type { SectionDetail, SongDetail } from '@/features/songs/queries';
import { PLAN_LIMITS } from '@/lib/plans';

const VERSE = '30000000-0000-0000-0000-000000000001';
const CHORUS = '30000000-0000-0000-0000-000000000002';

function section(id: string, kind: string, chords: string, lyrics: SectionDetail['lyrics'] = []): SectionDetail {
  return {
    id, kind, label: null, name: kind === 'verse' ? 'Verse' : 'Nakarat', position: 0, chords, bars_per_chord: 1, melody_range: null, rhythm_density: null,
    created_by: 'u', lyrics, recordings: [], comments: [],
  };
}

const song: SongDetail = {
  song: { id: 's', title: 'Song', key: 'Am', bpm: 90, status: 'draft', deleted_at: null },
  sections: [
    section(VERSE, 'verse', 'Am F C G', [
      { id: 'l1', body: 'not chosen', is_selected: false, author_id: 'u', created_at: '1', comments: [] },
      { id: 'l2', body: 'chosen words', is_selected: true, author_id: 'u', created_at: '2', comments: [] },
    ]),
    section(CHORUS, 'chorus', 'F G | Am'),
  ],
  recordings: [],
  comments: [],
  names: {},
  limits: PLAN_LIMITS.free,
};

const REPLY = '{"explanation":"Açıklama","variations":["V1"]}';
const input: ExplainInput = { teamId: 't', songId: 's', sectionId: VERSE, compareId: CHORUS, kind: 'startElsewhere', chordsText: 'C G Am F', style: 'akustik' };

function deps(over: Partial<ExplainDeps> = {}, complete: AiProvider['complete'] = async () => REPLY) {
  const provider: AiProvider = { name: 'fake', complete: vi.fn(complete) };
  const d: ExplainDeps = {
    loadSong: vi.fn(async () => song),
    reserve: vi.fn(async () => 'row1'),
    finish: vi.fn(async () => {}),
    usage: vi.fn(async () => ({ used: 3, limit: 10 })),
    provider,
    timeoutMs: 1000,
    ...over,
  };
  return { d, provider };
}

it('returns the reply and counts the call', async () => {
  const { d, provider } = deps();
  expect(await runExplain(d, input)).toEqual({ ok: true, reply: { explanation: 'Açıklama', variations: ['V1'] }, used: 3, limit: 10 });
  expect(d.finish).toHaveBeenCalledTimes(1);
  expect(d.finish).toHaveBeenCalledWith('row1', true);
  const user = vi.mocked(provider.complete).mock.calls[0][0].user;
  expect(user).toContain('akustik');
  expect(user).toContain('chosen words');
  expect(user).not.toContain('not chosen');
  expect(user).toContain('Am F C G');
});

it('releases the row when the provider fails', async () => {
  const { d } = deps({}, async () => {
    throw new Error('ai_http_429');
  });
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'failed' });
  expect(d.finish).toHaveBeenCalledWith('row1', false);
});

it('releases the row on an unparseable reply', async () => {
  const { d } = deps({}, async () => 'not json');
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'failed' });
  expect(d.finish).toHaveBeenCalledWith('row1', false);
});

it('times out a hanging provider', async () => {
  const { d } = deps({ timeoutMs: 20 }, (_p, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'failed' });
  expect(d.finish).toHaveBeenCalledWith('row1', false);
});

it('maps the limit error without calling the provider', async () => {
  const { d, provider } = deps({ reserve: vi.fn(async () => { throw new Error('ai_limit_reached'); }) });
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'limit' });
  expect(provider.complete).not.toHaveBeenCalled();
});

it('maps not_member to forbidden', async () => {
  const { d } = deps({ reserve: vi.fn(async () => { throw new Error('not_member'); }) });
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'forbidden' });
});

it('is stale when the section no longer produces that suggestion', async () => {
  const { d } = deps();
  expect(await runExplain(d, { ...input, sectionId: CHORUS, compareId: null, kind: 'startElsewhere' })).toEqual({ ok: false, error: 'stale' });
  expect(d.reserve).not.toHaveBeenCalled();
});

it('is forbidden for an unknown song or section', async () => {
  const { d } = deps({ loadSong: vi.fn(async () => null) });
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'forbidden' });
  const { d: d2 } = deps();
  expect(await runExplain(d2, { ...input, sectionId: 'nope' })).toEqual({ ok: false, error: 'forbidden' });
});

it('is off without a provider', async () => {
  const { d } = deps({ provider: null });
  expect(await runExplain(d, input)).toEqual({ ok: false, error: 'off' });
});

it('is stale when the suggestion the member sees differs from the stored one', async () => {
  const { d, provider } = deps();
  expect(await runExplain(d, { ...input, chordsText: 'G Am F C' })).toEqual({ ok: false, error: 'stale' });
  expect(d.reserve).not.toHaveBeenCalled();
  expect(provider.complete).not.toHaveBeenCalled();
});
