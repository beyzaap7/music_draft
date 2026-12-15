-- Trial feedback: members delete like the owner, drag-and-drop section order, whole-song recordings.

-- ===== Every member may delete team content (removing members stays owner-only) =====
drop policy sections_delete on public.sections;
create policy sections_delete on public.sections for delete to authenticated
  using (public.is_team_member(team_id));
drop policy lyric_ideas_delete on public.lyric_ideas;
create policy lyric_ideas_delete on public.lyric_ideas for delete to authenticated
  using (public.is_team_member(team_id));
drop policy recordings_delete on public.recordings;
create policy recordings_delete on public.recordings for delete to authenticated
  using (public.is_team_member(team_id));
drop policy comments_delete on public.comments;
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_team_member(team_id));

drop trigger sections_guard_delete on public.sections;
drop function public.guard_section_delete();

create or replace function public.trash_song(p_song uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team uuid;
begin
  select team_id into v_team from public.songs where id = p_song;
  if v_team is null or not public.is_team_member(v_team) then
    raise exception 'not_member';
  end if;
  update public.songs set deleted_at = now(), deleted_by = auth.uid()
  where id = p_song and deleted_at is null;
end;
$$;

create or replace function public.restore_song(p_song uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_song public.songs%rowtype;
begin
  select * into v_song from public.songs where id = p_song;
  if not found or not public.is_team_member(v_song.team_id) then
    raise exception 'not_member';
  end if;
  if v_song.deleted_at is null then
    return;
  end if;
  if v_song.deleted_at < now() - interval '30 days' then
    raise exception 'trash_expired';
  end if;
  update public.songs set deleted_at = null, deleted_by = null where id = p_song;
end;
$$;

-- ===== Drag and drop: put a section at a 0-based index of its song =====
create function public.place_section(p_section uuid, p_index int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sec public.sections%rowtype;
begin
  select * into v_sec from public.sections where id = p_section;
  if not found or not public.is_team_member(v_sec.team_id) then
    raise exception 'not_member';
  end if;
  -- Serialize concurrent moves within one song.
  perform 1 from public.songs where id = v_sec.song_id for update;
  with others as (
    select id, row_number() over (order by position, id) - 1 as i
    from public.sections where song_id = v_sec.song_id and id <> p_section
  ), target as (
    select greatest(0, least(p_index, (select count(*) from others))) as i
  ), placed as (
    select o.id, o.i + case when o.i >= t.i then 2 else 1 end as pos from others o cross join target t
    union all
    select p_section, t.i + 1 from target t
  )
  update public.sections s set position = placed.pos
  from placed where s.id = placed.id and s.position <> placed.pos;
end;
$$;
revoke execute on function public.place_section(uuid, int) from public, anon;
grant execute on function public.place_section(uuid, int) to authenticated;

-- ===== Whole-song recordings: section_id is null =====
alter table public.recordings alter column section_id drop not null;
create index recordings_song_idx on public.recordings (song_id);
create unique index recordings_one_selected_song on public.recordings (song_id) where is_selected and section_id is null;

-- New last parameter p_song: used when p_section is null. Older clients keep working.
drop function public.begin_recording(uuid, bigint, numeric, text, text, uuid);
create function public.begin_recording(p_section uuid, p_size bigint, p_duration numeric, p_mime text, p_label text,
  p_id uuid default null, p_song uuid default null)
returns table (id uuid, storage_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_team uuid;
  v_song uuid;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_existing public.recordings%rowtype;
  v_path text;
  v_limit bigint;
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
begin
  if p_section is not null then
    select s.team_id, s.song_id into v_team, v_song from public.sections s where s.id = p_section;
  else
    select s.team_id, s.id into v_team, v_song from public.songs s where s.id = p_song;
  end if;
  if v_team is null or not public.is_team_member(v_team) then
    raise exception using errcode = '42501', message = 'not_member';
  end if;
  if public.song_is_trashed(v_song) then
    raise exception 'song_trashed';
  end if;
  if public.recording_ext(p_mime) is null then
    raise exception 'unsupported_format';
  end if;
  if p_size is null or p_size <= 0 or p_duration is null or p_duration <= 0 then
    raise exception 'invalid_recording';
  end if;
  if p_size > 26214400 then
    raise exception 'recording_too_large';
  end if;
  if p_duration > 600 then
    raise exception 'recording_too_long';
  end if;
  if char_length(v_label) > 60 then
    raise exception 'invalid_recording';
  end if;

  -- Serialize concurrent uploads of one team so they cannot overshoot the limit together.
  perform 1 from public.teams t where t.id = v_team for update;

  select * into v_existing from public.recordings r where r.id = v_id;
  if found then
    if v_existing.author_id is distinct from auth.uid() or v_existing.song_id <> v_song
      or v_existing.section_id is distinct from p_section then
      raise exception 'not_author';
    end if;
    if v_existing.status = 'ready' or v_existing.created_at > now() - interval '24 hours' then
      return query select v_existing.id, v_existing.storage_path;
      return;
    end if;
  end if;

  v_limit := public.team_storage_limit_internal(v_team);
  if v_limit is not null and public.team_storage_used(v_team, v_id) + p_size > v_limit then
    raise exception 'storage_limit_reached';
  end if;

  if v_existing.id is not null then
    -- An expired reservation (device offline > 24 h) is renewed in place; the path stays the same.
    update public.recordings r set created_at = now(), updated_at = now(), size_bytes = p_size,
      duration_sec = round(p_duration, 1), mime = p_mime
    where r.id = v_id;
    return query select v_existing.id, v_existing.storage_path;
    return;
  end if;

  v_path := v_team || '/' || v_song || '/' || v_id || '.' || public.recording_ext(p_mime);
  insert into public.recordings (id, section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, label)
  values (v_id, p_section, v_team, v_song, auth.uid(), v_path, p_mime, p_size, round(p_duration, 1), v_label);
  return query select v_id, v_path;
end;
$$;
revoke execute on function public.begin_recording(uuid, bigint, numeric, text, text, uuid, uuid) from public, anon;
grant execute on function public.begin_recording(uuid, bigint, numeric, text, text, uuid, uuid) to authenticated;

create or replace function public.select_recording(p_id uuid, p_selected boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_rec public.recordings%rowtype;
begin
  select * into v_rec from public.recordings where id = p_id;
  if not found or not public.is_team_member(v_rec.team_id) then
    raise exception 'not_member';
  end if;
  if v_rec.status <> 'ready' then
    raise exception 'not_ready';
  end if;
  if p_selected then
    update public.recordings set is_selected = false
    where song_id = v_rec.song_id and section_id is not distinct from v_rec.section_id and is_selected and id <> p_id;
  end if;
  update public.recordings set is_selected = p_selected, updated_at = now()
  where id = p_id and is_selected <> p_selected;
end;
$$;

-- A whole-song recording has no section: its activity target carries only the song title.
create or replace function public.log_recording_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_verb text;
begin
  if new.status = 'ready' and old.status = 'pending' then
    v_verb := 'recording_added';
  elsif new.is_selected and not old.is_selected then
    v_verb := 'recording_selected';
  else
    return new;
  end if;
  insert into public.activity (team_id, actor_id, verb, song_id, target)
  values (new.team_id, auth.uid(), v_verb, new.song_id, coalesce(
    public.section_target(new.section_id),
    (select jsonb_build_object('song_title', s.title) from public.songs s where s.id = new.song_id)));
  return new;
end;
$$;
