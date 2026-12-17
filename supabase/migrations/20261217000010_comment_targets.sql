-- Comments on anything: a song, a section, a lyric idea or a recording (whole-song ones included).

alter table public.comments alter column section_id drop not null;
alter table public.comments add column song_id uuid references public.songs (id) on delete cascade;
alter table public.comments add column lyric_idea_id uuid references public.lyric_ideas (id) on delete cascade;
update public.comments c set song_id = s.song_id from public.sections s where s.id = c.section_id;
alter table public.comments alter column song_id set not null;
alter table public.comments add constraint comments_one_target check (lyric_idea_id is null or recording_id is null);
create index comments_song_idx on public.comments (song_id);
create index comments_lyric_idea_idx on public.comments (lyric_idea_id) where lyric_idea_id is not null;
create index comments_recording_idx on public.comments (recording_id) where recording_id is not null;

grant insert (song_id, lyric_idea_id) on public.comments to authenticated;

-- The most specific target decides section, song and team; client-sent parents may only agree with it.
create or replace function public.set_comment_defaults() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_section uuid;
  v_song uuid;
  v_team uuid;
begin
  if new.recording_id is not null then
    select r.section_id, r.song_id, r.team_id into v_section, v_song, v_team
    from public.recordings r where r.id = new.recording_id and r.status = 'ready';
    if not found or (new.section_id is not null and new.section_id is distinct from v_section) then
      raise exception 'recording_not_in_section';
    end if;
  elsif new.lyric_idea_id is not null then
    select s.id, s.song_id, s.team_id into v_section, v_song, v_team
    from public.lyric_ideas l join public.sections s on s.id = l.section_id where l.id = new.lyric_idea_id;
  elsif new.section_id is not null then
    select s.id, s.song_id, s.team_id into v_section, v_song, v_team
    from public.sections s where s.id = new.section_id;
  else
    select s.id, s.team_id into v_song, v_team from public.songs s where s.id = new.song_id;
  end if;
  if v_song is null then
    raise exception 'comment_target_missing';
  end if;
  if (new.section_id is not null and new.section_id is distinct from v_section)
    or (new.song_id is not null and new.song_id <> v_song) then
    raise exception 'comment_target_mismatch';
  end if;
  if public.song_is_trashed(v_song) then
    raise exception 'song_trashed';
  end if;
  new.section_id := v_section;
  new.song_id := v_song;
  new.team_id := v_team;
  new.author_id := coalesce(auth.uid(), new.author_id);
  return new;
end;
$$;

-- Without a section the activity target carries only the song title.
create or replace function public.log_comment_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.activity (team_id, actor_id, verb, song_id, target)
  values (new.team_id, auth.uid(), 'comment_added', new.song_id, coalesce(
    public.section_target(new.section_id),
    (select jsonb_build_object('song_title', s.title) from public.songs s where s.id = new.song_id)));
  return new;
end;
$$;
