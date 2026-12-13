'use server';

import { refresh } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { type EditableTable, type FieldValue, validateField } from '@/lib/field-rules';
import type { TablesInsert } from '@/lib/supabase/database.types';
import { tr } from '@/lib/i18n/tr';

export type CreateSongResult = { id: string } | { error: 'limit' | 'invalid' | 'generic' };

export async function createSong(teamId: string, title: string): Promise<CreateSongResult> {
  const v = validateField('songs', 'title', title);
  if (!v.ok) return { error: 'invalid' };
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from('songs')
    // created_by is filled by a DB trigger (and is not insertable by clients).
    .insert({ team_id: teamId, title: v.value as string } as TablesInsert<'songs'>)
    .select('id')
    .single();
  if (error?.message.includes('song_limit_reached')) return { error: 'limit' };
  if (error || !data) return { error: 'generic' };
  refresh();
  return { id: data.id };
}

export type SaveFieldInput = { table: EditableTable; id: string; field: string; expected: string; next: string };
export type SaveFieldResult =
  | { status: 'saved'; value: string }
  | { status: 'conflict'; current: string; by: string | null }
  | { status: 'error'; message?: string };

const asText = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * Compare-and-set of one field: writes `next` only if the field still holds `expected`.
 * Otherwise reports the current value and who changed the row last, so nothing is overwritten silently.
 */
export async function saveField(input: SaveFieldInput): Promise<SaveFieldResult> {
  const next = validateField(input.table, input.field, input.next);
  if (!next.ok) return { status: 'error', message: next.error };
  const exp = validateField(input.table, input.field, input.expected);
  const expected: FieldValue = exp.ok ? exp.value : input.expected;

  const supabase = await createServerClient();
  let q = supabase
    .from(input.table)
    .update({ [input.field]: next.value } as never)
    .eq('id', input.id);
  q = expected === null ? q.is(input.field as never, null) : q.eq(input.field as never, expected as never);
  const { data, error } = await q.select('id');
  if (error) return { status: 'error' };
  if (data && data.length === 1) return { status: 'saved', value: asText(next.value) };

  const { data: row } = await supabase.from(input.table).select('*').eq('id', input.id).maybeSingle();
  if (!row) return { status: 'error' };
  const r = row as Record<string, unknown>;
  const current = asText(r[input.field]);
  if (current === asText(next.value)) return { status: 'saved', value: current };
  // The value did not change but the update was refused: not allowed (e.g. song in trash).
  if (current === asText(expected)) return { status: 'error' };

  let by: string | null = null;
  if (typeof r.updated_by === 'string') {
    const { data: p } = await supabase.from('profiles').select('display_name').eq('id', r.updated_by).maybeSingle();
    by = p?.display_name || null;
  }
  return { status: 'conflict', current, by };
}

type ActionResult = { error?: string };

function failure(error: { message: string } | null): ActionResult {
  if (!error) return {};
  const code = Object.keys(tr.errors).find((k) => error.message.includes(k));
  return { error: code ? tr.errors[code as keyof typeof tr.errors] : tr.errors.generic };
}

export async function addSection(songId: string, kind: string): Promise<ActionResult> {
  const v = validateField('sections', 'kind', kind);
  if (!v.ok) return { error: v.error };
  const supabase = await createServerClient();
  // team_id, position and created_by are filled by a DB trigger.
  const { error } = await supabase.from('sections').insert({ song_id: songId, kind: v.value } as TablesInsert<'sections'>);
  refresh();
  return failure(error);
}

export async function moveSection(sectionId: string, dir: -1 | 1): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('move_section', { p_section: sectionId, p_dir: dir });
  refresh();
  return failure(error);
}

export async function deleteSection(sectionId: string): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from('sections').delete().eq('id', sectionId).select('id');
  refresh();
  if (!error && !data?.length) return { error: tr.errors.not_owner };
  return failure(error);
}

export async function trashSong(songId: string): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('trash_song', { p_song: songId });
  refresh();
  return failure(error);
}

export async function addLyric(sectionId: string, body: string): Promise<ActionResult> {
  const v = validateField('lyric_ideas', 'body', body);
  if (!v.ok) return { error: v.error };
  const supabase = await createServerClient();
  // team_id and author_id are filled by a DB trigger.
  const { error } = await supabase.from('lyric_ideas').insert({ section_id: sectionId, body: v.value } as TablesInsert<'lyric_ideas'>);
  refresh();
  return failure(error);
}

export async function selectLyric(lyricId: string, selected: boolean): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('select_lyric', { p_lyric: lyricId, p_selected: selected });
  refresh();
  return failure(error);
}

export async function deleteLyric(lyricId: string): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from('lyric_ideas').delete().eq('id', lyricId).select('id');
  refresh();
  if (!error && !data?.length) return { error: tr.errors.not_owner };
  return failure(error);
}

export async function restoreSong(songId: string): Promise<{ error?: 'limit' | 'expired' | 'generic' }> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('restore_song', { p_song: songId });
  refresh();
  if (!error) return {};
  if (error.message.includes('song_limit_reached')) return { error: 'limit' };
  if (error.message.includes('trash_expired')) return { error: 'expired' };
  return { error: 'generic' };
}
