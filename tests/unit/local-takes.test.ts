import 'fake-indexeddb/auto';
import { appendChunk, createTake, finishTake, getTakeBlob, listTakes, removeTake, saveFileTake, takeLockName, updateTake } from '@/lib/recording/local-takes';

const meta = { teamId: 't', songId: 'song-1', sectionId: 'sec', sectionName: 'Verse', mime: 'audio/webm', label: null };

test('chunks appended in order come back as one blob', async () => {
  const id = await createTake(meta);
  await appendChunk(id, new Blob(['ab']));
  await appendChunk(id, new Blob(['cde']));
  await finishTake(id, 2);
  const blob = await getTakeBlob(id);
  expect(blob.size).toBe(5);
  expect(await blob.text()).toBe('abcde');
  expect(blob.type).toBe('audio/webm');
  const [take] = (await listTakes('song-1')).filter((t) => t.id === id);
  expect(take).toMatchObject({ state: 'ready', durationSec: 2 });
  await removeTake(id);
});

test('a take interrupted mid-recording is recoverable with duration from chunk count', async () => {
  const id = await createTake(meta);
  for (let i = 0; i < 5; i++) await appendChunk(id, new Blob(['x']));
  const take = (await listTakes('song-1')).find((t) => t.id === id);
  expect(take).toMatchObject({ state: 'ready', durationSec: 5 });
  await removeTake(id);
});

test('listTakes filters by song, removeTake deletes chunks too', async () => {
  const a = await saveFileTake(meta, new Blob(['abc'], { type: 'audio/wav' }), 3);
  const b = await saveFileTake({ ...meta, songId: 'song-2' }, new Blob(['z']), 1);
  expect((await listTakes('song-1')).map((t) => t.id)).toEqual([a]);
  await updateTake(a, { state: 'failed', error: 'network' });
  expect((await listTakes('song-1'))[0]).toMatchObject({ state: 'failed', error: 'network' });
  await removeTake(a);
  await removeTake(b);
  expect(await listTakes('song-1')).toEqual([]);
  await expect(getTakeBlob(a)).rejects.toThrow();
});

test('a take still being recorded in another tab (its lock is held) is not recovered', async () => {
  const id = await createTake(meta);
  await appendChunk(id, new Blob(['x']));
  vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [{ name: takeLockName(id) }], pending: [] }) } });
  try {
    const take = (await listTakes('song-1')).find((t) => t.id === id);
    expect(take?.state).toBe('recording');
  } finally {
    vi.unstubAllGlobals();
  }
  expect((await listTakes('song-1')).find((t) => t.id === id)?.state).toBe('ready');
  await removeTake(id);
});
