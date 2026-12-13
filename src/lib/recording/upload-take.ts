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
  const fail = async (error: string): Promise<UploadResult> => {
    await updateTake(id, { state: 'failed', error });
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
    if (put.error && put.error !== 'exists') return fail(put.error);
    const finished = await deps.finish(server.id);
    if (finished.error) return fail(finished.error);
    await removeTake(id);
    return { ok: true };
  } catch {
    return fail('network');
  }
}
