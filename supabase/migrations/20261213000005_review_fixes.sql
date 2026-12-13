-- Review fixes: protect others' lyric ideas from section deletion; compare-and-set via RPC body.

-- ===== A non-owner cannot delete a section that holds someone else's lyric ideas =====
create function public.guard_section_delete() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- auth.uid() is null for system deletes (trash purge cascades), which are allowed.
  if auth.uid() is not null and not public.is_team_owner(old.team_id) and exists (
    select 1 from public.lyric_ideas where section_id = old.id and author_id <> auth.uid()
  ) then
    raise exception 'section_has_others_lyrics';
  end if;
  return old;
end;
$$;

create trigger sections_guard_delete before delete on public.sections
  for each row execute function public.guard_section_delete();

-- ===== Compare-and-set of one editable field =====
-- Values travel in the request body (a URL filter breaks on long lyrics). Runs as the caller,
-- so RLS and column grants still decide what may be written.
create function public.save_field(p_table text, p_id uuid, p_field text, p_expected text, p_next text) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_type text;
  v_id uuid;
  v_current text;
  v_by uuid;
  v_rows int;
begin
  v_type := case p_table || '.' || p_field
    when 'songs.title' then 'text'
    when 'songs.key' then 'text'
    when 'songs.bpm' then 'int'
    when 'songs.status' then 'text'
    when 'sections.kind' then 'text'
    when 'sections.label' then 'text'
    when 'sections.chords' then 'text'
    when 'sections.bars_per_chord' then 'smallint'
    when 'lyric_ideas.body' then 'text'
  end;
  if v_type is null then
    raise exception 'field_not_editable';
  end if;

  execute format(
    'update public.%I set %I = $1::%s where id = $2 and %I is not distinct from $3::%s returning id',
    p_table, p_field, v_type, p_field, v_type)
  into v_id using p_next, p_id, p_expected;
  if v_id is not null then
    return jsonb_build_object('status', 'saved');
  end if;

  execute format('select %I::text, updated_by from public.%I where id = $1', p_field, p_table)
  into v_current, v_by using p_id;
  get diagnostics v_rows = row_count;  -- EXECUTE does not set FOUND
  if v_rows = 0 then
    return jsonb_build_object('status', 'missing');
  end if;
  return jsonb_build_object('status', 'conflict', 'current', v_current, 'updated_by', v_by);
end;
$$;

revoke execute on function public.save_field(text, uuid, text, text, text) from public, anon;
grant execute on function public.save_field(text, uuid, text, text, text) to authenticated;
