import 'fake-indexeddb/auto';
import { listTakes, saveFileTake } from '@/lib/recording/local-takes';
import { uploadTake, type UploadDeps } from '@/lib/recording/upload-take';

const meta = { teamId: 't', songId: 'up-song', sectionId: 'sec', sectionName: 'Verse', mime: 'audio/webm', label: null };

function deps(over: Partial<UploadDeps> = {}) {
  const calls = { begin: 0, put: 0, finish: 0 };
  const d: UploadDeps = {
    begin: async () => (calls.begin++, { id: 'r1', path: 'p/r1.webm' }),
    put: async () => (calls.put++, {}),
    finish: async () => (calls.finish++, {}),
    ...over,
  };
  return { d, calls };
}

afterEach(async () => {
  const { removeTake } = await import('@/lib/recording/local-takes');
  for (const t of await listTakes('up-song')) await removeTake(t.id);
});

test('happy path uploads once and removes the local copy', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d, calls } = deps();
  expect(await uploadTake(id, d)).toEqual({ ok: true });
  expect(calls).toEqual({ begin: 1, put: 1, finish: 1 });
  expect(await listTakes('up-song')).toEqual([]);
});

test('a limit rejection keeps the take with its reason', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d } = deps({ begin: async () => ({ error: 'storage_limit_reached' }) });
  expect(await uploadTake(id, d)).toEqual({ ok: false, error: 'storage_limit_reached' });
  expect((await listTakes('up-song'))[0]).toMatchObject({ id, state: 'failed', error: 'storage_limit_reached' });
});

test('a network failure keeps the take and the retry does not begin again', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const first = deps({ put: async () => { throw new TypeError('Failed to fetch'); } });
  expect(await uploadTake(id, first.d)).toEqual({ ok: false, error: 'network' });
  expect((await listTakes('up-song'))[0]).toMatchObject({ state: 'failed', server: { id: 'r1', path: 'p/r1.webm' } });
  const second = deps();
  expect(await uploadTake(id, second.d)).toEqual({ ok: true });
  expect(second.calls.begin).toBe(0);
  expect(await listTakes('up-song')).toEqual([]);
});

test('an object that already exists counts as uploaded', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d } = deps({ put: async () => ({ error: 'exists' }) });
  expect(await uploadTake(id, d)).toEqual({ ok: true });
  expect(await listTakes('up-song')).toEqual([]);
});

test('a finish failure keeps the take', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d } = deps({ finish: async () => ({ error: 'upload_missing' }) });
  expect(await uploadTake(id, d)).toEqual({ ok: false, error: 'upload_missing' });
  expect(await listTakes('up-song')).toHaveLength(1);
});

test('two simultaneous uploads of one take create one recording', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d, calls } = deps();
  const [a, b] = await Promise.all([uploadTake(id, d), uploadTake(id, d)]);
  expect([a, b]).toContainEqual({ ok: true });
  expect(calls.begin).toBe(1);
});

test('a rejected put (expired reservation) forgets the server row so the retry begins again', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const first = deps({ put: async () => ({ error: 'generic' }) });
  expect(await uploadTake(id, first.d)).toEqual({ ok: false, error: 'generic' });
  expect((await listTakes('up-song'))[0].server).toBeUndefined();
  const second = deps();
  expect(await uploadTake(id, second.d)).toEqual({ ok: true });
  expect(second.calls.begin).toBe(1);
});

test('finish reporting a missing upload forgets the server row', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  const { d } = deps({ finish: async () => ({ error: 'upload_missing' }) });
  await uploadTake(id, d);
  expect((await listTakes('up-song'))[0].server).toBeUndefined();
});

test('begin receives the local take so its id becomes the recording id', async () => {
  const id = await saveFileTake(meta, new Blob(['abc']), 3);
  let seen = '';
  const { d } = deps({ begin: async (t) => ((seen = t.id), { id: t.id, path: 'p' }) });
  await uploadTake(id, d);
  expect(seen).toBe(id);
});
