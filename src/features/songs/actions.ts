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
  /** Row deleted or no longer writable by this user: retrying will not help. */
  | { status: 'gone' }
  | { status: 'error'; message?: string };

const asText = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const asParam = (v: FieldValue) => (v === null ? null : String(v));

/**
 * Compare-and-set of one field (DB function save_field): writes `next` only if the field still holds
 * `expected`. Otherwise reports the current value and who changed the row last, so nothing is
 * overwritten silently.
 */
export async function saveField(input: SaveFieldInput): Promise<SaveFieldResult> {
  const next = validateField(input.table, input.field, input.next);
  if (!next.ok) return { status: 'error', message: next.error };
  const exp = validateField(input.table, input.field, input.expected);
  const expected: FieldValue = exp.ok ? exp.value : input.expected;

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc('save_field', {
    p_table: input.table,
    p_id: input.id,
    p_field: input.field,
    // Generated types mark these as non-null; the function treats null as SQL NULL.
    p_expected: asParam(expected) as string,
    p_next: asParam(next.value) as string,
  });
  if (error || !data) return { status: 'error' };
  const res = data as { status: string; current?: string | null; updated_by?: string | null };
  if (res.status === 'saved') return { status: 'saved', value: asText(next.value) };
  if (res.status === 'missing') return { status: 'gone' };

  const current = asText(res.current);
  if (current === asText(next.value)) return { status: 'saved', value: current };
  // The value did not change but the update was refused: no longer allowed (e.g. song in trash).
  if (current === asText(expected)) return { status: 'gone' };

  let by: string | null = null;
  if (res.updated_by) {
    const { data: p } = await supabase.from('profiles').select('display_name').eq('id', res.updated_by).maybeSingle();
    by = p?.display_name || null;
  }
  return { status: 'conflict', current, by };
}

export type ApplyChordsInput = { id: string; expectedChords: string; expectedBars: number; chords: string; bars: number };
export type ApplyChordsResult = 'saved' | 'conflict' | 'gone' | 'error';

/** Chords and bars per chord of a section, compare-and-set together (DB function apply_section_chords). */
export async function applyChords(input: ApplyChordsInput): Promise<ApplyChordsResult> {
  const chords = validateField('sections', 'chords', input.chords);
  const bars = validateField('sections', 'bars_per_chord', String(input.bars));
  if (!chords.ok || !bars.ok || typeof input.expectedChords !== 'string' || !Number.isInteger(input.expectedBars)) return 'error';

  const supabase = await createServerClient();
  const { data, error } = await supabase.rpc('apply_section_chords', {
    p_id: input.id,
    p_expected_chords: input.expectedChords,
    p_expected_bars: input.expectedBars,
    p_chords: chords.value as string,
    p_bars: bars.value as number,
  });
  if (error || !data) return 'error';
  const res = data as { status: string; chords?: string; bars?: number };
  if (res.status === 'saved') return 'saved';
  if (res.status === 'missing') return 'gone';
  // Unchanged values but the update was refused: no longer allowed (e.g. song in trash).
  if (res.chords === input.expectedChords && res.bars === input.expectedBars) return 'gone';
  return 'conflict';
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

/** Puts a section at a 0-based index of its song (drag and drop). */
export async function placeSection(sectionId: string, index: number): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { error } = await supabase.rpc('place_section', { p_section: sectionId, p_index: index });
  refresh();
  return failure(error);
}

export async function deleteSection(sectionId: string): Promise<ActionResult> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from('sections').delete().eq('id', sectionId).select('id');
  refresh();
  if (!error && !data?.length) return { error: tr.errors.generic };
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
  if (!error && !data?.length) return { error: tr.errors.generic };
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
