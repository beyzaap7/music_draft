import { beginRecording, finishRecording } from '@/features/recordings/actions';
import { createBrowserClient } from '@/lib/supabase/client';
import { baseMime } from '@/lib/recording/media';
import type { UploadDeps } from '@/lib/recording/upload-take';

/** Fired on window whenever local takes are added, sent or removed. */
export const TAKES_EVENT = 'band:takes-changed';

export function notifyTakesChanged() {
  window.dispatchEvent(new Event(TAKES_EVENT));
}

/** Upload dependencies for the browser: server actions + direct Storage upload with the user's session. */
export function browserUploadDeps(): UploadDeps {
  const supabase = createBrowserClient();
  return {
    begin: (t, sizeBytes) =>
      beginRecording({
        id: t.id,
        songId: t.songId,
        sectionId: t.sectionId,
        sizeBytes,
        durationSec: Math.max(0.1, t.durationSec ?? 0.1),
        mime: baseMime(t.mime),
        label: t.label,
      }),
    put: async (path, blob, mime) => {
      const { error } = await supabase.storage.from('recordings').upload(path, blob, { contentType: baseMime(mime), upsert: false });
      if (!error) return {};
      const status = Number((error as { status?: number; statusCode?: string }).status ?? (error as { statusCode?: string }).statusCode);
      if (status === 409 || /exists|duplicate/i.test(error.message)) return { error: 'exists' };
      if (status === 413) return { error: 'recording_too_large' };
      if (status === 415 || /mime/i.test(error.message)) return { error: 'unsupported_format' };
      if (status === 400 || status === 403) return { error: 'generic' };
      return { error: 'network' };
    },
    finish: finishRecording,
  };
}

const EXT_MIME: Record<string, string> = {
  m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg', aac: 'audio/aac',
};

/** File MIME, guessed from the extension when the browser reports none. */
export function fileMime(file: File): string {
  if (file.type) return baseMime(file.type);
  return EXT_MIME[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
}

/** Duration of an audio file from its metadata (webm without duration is probed by seeking to the end). */
export function readDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (fn: () => void) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('timeout'))), 10_000);
    audio.preload = 'metadata';
    audio.onerror = () => finish(() => reject(new Error('unreadable')));
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) return finish(() => resolve(audio.duration));
      audio.ondurationchange = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) finish(() => resolve(audio.duration));
      };
      audio.currentTime = 1e7;
    };
    audio.src = url;
  });
}
