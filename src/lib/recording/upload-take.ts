import { getTake, getTakeBlob, removeTake, updateTake, type LocalTake } from '@/lib/recording/local-takes';

export type UploadDeps = {
  begin(t: LocalTake, sizeBytes: number): Promise<{ id: string; path: string } | { error: string }>;
  put(path: string, blob: Blob, mime: string): Promise<{ error?: 'exists' | string }>;
  finish(id: string): Promise<{ error?: string }>;
};

export type UploadResult = { ok: true } | { ok: false; error: string };

/** Sends one local take (one attempt per take at a time) to the server. The local copy is removed only after the server marks it ready. */
const inFlight = new Set<string>();

export async function uploadTake(id: string, deps: UploadDeps): Promise<UploadResult> {
  if (inFlight.has(id)) return { ok: false, error: 'busy' };
  inFlight.add(id);
  try {
    return await send(id, deps);
  } finally {
    inFlight.delete(id);
  }
}

async function send(id: string, deps: UploadDeps): Promise<UploadResult> {
  const take = await getTake(id);
  if (!take) return { ok: false, error: 'generic' };
  const fail = async (error: string, forgetServer = false): Promise<UploadResult> => {
    // Forgetting the server row makes the next attempt begin again (same id: the server renews or returns it).
    await updateTake(id, { state: 'failed', error, ...(forgetServer ? { server: undefined } : {}) });
    return { ok: false, error };
  };
  try {
    const blob = await getTakeBlob(id);
    let server = take.server;
    if (!server) {
      const begun = await deps.begin(take, blob.size);
      if ('error' in begun) return fail(begun.error);
      server = begun;
      await updateTake(id, { server });
    }
    const put = await deps.put(server.path, blob, take.mime);
    // A refused put (e.g. the 24 h reservation expired) needs a fresh begin; a network error does not.
    if (put.error && put.error !== 'exists') return fail(put.error, put.error !== 'network');
    const finished = await deps.finish(server.id);
    if (finished.error) return fail(finished.error, finished.error === 'upload_missing' || finished.error === 'not_author');
    await removeTake(id);
    return { ok: true };
  } catch {
    return fail('network');
  }
}
