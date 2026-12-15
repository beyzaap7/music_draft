// Device-local safety copy of every take (IndexedDB). A take is deleted only after the server confirms it.
// Chunks are stored as ArrayBuffers: Blobs in IndexedDB are unreliable on older iOS Safari.

export type LocalTake = {
  id: string;
  teamId: string;
  songId: string;
  /** null: a recording of the whole song. */
  sectionId: string | null;
  sectionName: string;
  mime: string;
  label: string | null;
  durationSec: number | null;
  createdAt: number;
  state: 'recording' | 'ready' | 'failed';
  error?: string;
  server?: { id: string; path: string };
};

export type TakeMeta = Omit<LocalTake, 'id' | 'createdAt' | 'state' | 'durationSec'>;

type ChunkRow = { takeId: string; data: ArrayBuffer };

const DB_NAME = 'band-takes';
const TAKES = 'takes';
const CHUNKS = 'chunks';

/** Ids of takes a recorder in this tab is still writing; the recorder adds and removes them. */
export const liveTakes = new Set<string>();

/** Web Lock a recorder holds while writing a take, so other tabs do not "recover" it mid-recording. */
export function takeLockName(id: string): string {
  return `band-take:${id}`;
}

async function heldElsewhere(id: string): Promise<boolean> {
  try {
    const state = await globalThis.navigator?.locks?.query();
    return !!state?.held?.some((l) => l.name === takeLockName(id));
  } catch {
    return false;
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore(TAKES, { keyPath: 'id' }).createIndex('songId', 'songId');
      db.createObjectStore(CHUNKS, { autoIncrement: true }).createIndex('takeId', 'takeId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('aborted'));
  });
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getTake(id: string): Promise<LocalTake | undefined> {
  const db = await openDb();
  return result(db.transaction(TAKES).objectStore(TAKES).get(id) as IDBRequest<LocalTake | undefined>);
}

async function putTake(take: LocalTake): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(TAKES, 'readwrite');
  tx.objectStore(TAKES).put(take);
  await done(tx);
}

export async function createTake(meta: TakeMeta): Promise<string> {
  const id = crypto.randomUUID();
  await putTake({ ...meta, id, createdAt: Date.now(), state: 'recording', durationSec: null });
  return id;
}

export async function appendChunk(id: string, chunk: Blob): Promise<void> {
  const data = await chunk.arrayBuffer();
  const db = await openDb();
  const tx = db.transaction(CHUNKS, 'readwrite');
  tx.objectStore(CHUNKS).add({ takeId: id, data } satisfies ChunkRow);
  await done(tx);
}

export async function finishTake(id: string, durationSec: number): Promise<void> {
  await updateTake(id, { state: 'ready', durationSec });
}

export async function saveFileTake(meta: TakeMeta, file: Blob, durationSec: number): Promise<string> {
  const id = await createTake(meta);
  await appendChunk(id, file);
  await finishTake(id, durationSec);
  return id;
}

export async function updateTake(id: string, patch: Partial<LocalTake>): Promise<void> {
  const take = await getTake(id);
  if (!take) throw new Error('take_not_found');
  await putTake({ ...take, ...patch, id });
}

async function chunksOf(id: string): Promise<ArrayBuffer[]> {
  const db = await openDb();
  const rows = await result(db.transaction(CHUNKS).objectStore(CHUNKS).index('takeId').getAll(id) as IDBRequest<ChunkRow[]>);
  return rows.map((r) => r.data);
}

export async function getTakeBlob(id: string): Promise<Blob> {
  const take = await getTake(id);
  if (!take) throw new Error('take_not_found');
  return new Blob(await chunksOf(id), { type: take.mime });
}

/** Takes of one song, oldest first. A take left mid-recording (tab closed) is recoverable: duration ≈ 1 s per chunk. */
export async function listTakes(songId: string): Promise<LocalTake[]> {
  const db = await openDb();
  const takes = await result(db.transaction(TAKES).objectStore(TAKES).index('songId').getAll(songId) as IDBRequest<LocalTake[]>);
  const out: LocalTake[] = [];
  for (const t of takes.sort((a, b) => a.createdAt - b.createdAt)) {
    if (t.state === 'recording' && !liveTakes.has(t.id) && !(await heldElsewhere(t.id))) {
      const n = (await chunksOf(t.id)).length;
      if (n === 0) continue;
      const recovered = { ...t, state: 'ready' as const, durationSec: n };
      await putTake(recovered);
      out.push(recovered);
    } else {
      out.push(t);
    }
  }
  return out;
}

export async function removeTake(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([TAKES, CHUNKS], 'readwrite');
  tx.objectStore(TAKES).delete(id);
  const idx = tx.objectStore(CHUNKS).index('takeId');
  const req = idx.openKeyCursor(IDBKeyRange.only(id));
  req.onsuccess = () => {
    const cursor = req.result;
    if (cursor) {
      tx.objectStore(CHUNKS).delete(cursor.primaryKey);
      cursor.continue();
    }
  };
  await done(tx);
}
