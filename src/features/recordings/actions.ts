'use server';

import { refresh } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { drainStorageCleanup } from '@/features/recordings/storage-cleanup';
import type { CommentTarget } from '@/lib/comments';
import type { TablesInsert } from '@/lib/supabase/database.types';

const KNOWN_ERRORS = [
  'storage_limit_reached', 'recording_too_large', 'recording_too_long', 'unsupported_format',
  'song_trashed', 'upload_missing', 'not_author', 'not_ready', 'not_member', 'invalid_recording',
];

/** Maps a DB exception to its code (the RPCs raise the code as the message). */
function code(message: string | undefined): string {
  return KNOWN_ERRORS.find((c) => message?.includes(c)) ?? 'generic';
}

export async function beginRecording(input: {
  /** The device's take id; reused as the recording id so repeated begins are idempotent. */
  id: string;
  songId: string;
  /** null: a recording of the whole song. */
  sectionId: string | null;
  sizeBytes: number;
  durationSec: number;
  mime: string;
  label: string | null;
}): Promise<{ id: string; path: string } | { error: string }> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc('begin_recording', {
    // Generated types mark it as non-null; null means p_song is the target.
    p_section: input.sectionId as string,
    p_size: input.sizeBytes,
    p_duration: input.durationSec,
    p_mime: input.mime,
    p_label: input.label as string,
    p_id: input.id,
    ...(input.sectionId === null ? { p_song: input.songId } : {}),
  });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return { error: code(error?.message) };
  return { id: row.id, path: row.storage_path };
}

export async function finishRecording(id: string): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('finish_recording', { p_id: id });
  if (error) return { error: code(error.message) };
  refresh();
  return {};
}

export async function selectRecording(id: string, selected: boolean): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('select_recording', { p_id: id, p_selected: selected });
  if (error) return { error: code(error.message) };
  refresh();
  return {};
}

export async function deleteRecording(id: string): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from('recordings').delete().eq('id', id).select('id');
  if (error) return { error: 'generic' };
  if (!data?.length) return { error: 'not_author' };
  try {
    await drainStorageCleanup();
  } catch (e) {
    // The daily cron retries; the recording itself is already gone.
    console.error('storage cleanup failed', e);
  }
  refresh();
  return {};
}

export async function addComment(input: {
  target: CommentTarget;
  body: string;
  /** Moment of the recording; ignored for other targets. */
  atSec?: number;
}): Promise<{ error?: 'invalid' | 'generic' }> {
  const body = input.body.trim();
  if (!body || body.length > 2000) return { error: 'invalid' };
  const { target } = input;
  const atSec = 'recordingId' in target && input.atSec !== undefined ? Math.min(600, Math.max(0, Math.round(input.atSec * 10) / 10)) : null;
  const supabase = await createServerClient();
  const { error } = await supabase.from('comments').insert({
    ...('recordingId' in target
      ? { recording_id: target.recordingId, at_sec: atSec }
      : 'lyricIdeaId' in target
        ? { lyric_idea_id: target.lyricIdeaId }
        : 'sectionId' in target
          ? { section_id: target.sectionId }
          : { song_id: target.songId }),
    body,
  } as TablesInsert<'comments'>);
  if (error) return { error: 'generic' };
  refresh();
  return {};
}

export async function deleteComment(id: string): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from('comments').delete().eq('id', id).select('id');
  if (error) return { error: 'generic' };
  if (!data?.length) return { error: 'not_author' };
  refresh();
  return {};
}
