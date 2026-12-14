-- Section tags for the theory engine's contrast score: melody range and rhythm density (spec §8).

alter table public.sections
  add column melody_range text check (melody_range in ('narrow', 'medium', 'wide')),
  add column rhythm_density text check (rhythm_density in ('sparse', 'medium', 'dense'));

grant update (melody_range, rhythm_density) on public.sections to authenticated;

-- save_field: same as 20261213000005, plus the two tag fields.
create or replace function public.save_field(p_table text, p_id uuid, p_field text, p_expected text, p_next text) returns jsonb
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
    when 'sections.melody_range' then 'text'
    when 'sections.rhythm_density' then 'text'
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
