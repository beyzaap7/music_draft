-- Songs, sections, lyric ideas: RLS, column grants, song limit, trash, ordering, selection.

-- ===== Tables =====
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  key text check (key is null or char_length(key) <= 12),
  bpm int check (bpm is null or bpm between 20 and 300),
  status text not null default 'idea' check (status in ('idea', 'demo', 'ready')),
  created_by uuid not null references auth.users (id),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null
);
create index songs_team_idx on public.songs (team_id);

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('intro', 'verse', 'pre_chorus', 'chorus', 'bridge', 'outro', 'custom')),
  label text check (label is null or char_length(label) <= 40),
  position int not null,
  chords text not null default '' check (char_length(chords) <= 500),
  bars_per_chord smallint not null default 1 check (bars_per_chord between 1 and 8),
  created_by uuid not null references auth.users (id),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sections_song_idx on public.sections (song_id, position);
create index sections_team_idx on public.sections (team_id);

create table public.lyric_ideas (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  is_selected boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lyric_ideas_section_idx on public.lyric_ideas (section_id);
create index lyric_ideas_team_idx on public.lyric_ideas (team_id);
create unique index lyric_ideas_one_selected on public.lyric_ideas (section_id) where is_selected;

-- ===== Limit =====
create function public.team_song_limit(p_team uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select case plan when 'free' then 3 else null end from public.teams where id = p_team;
$$;

create function public.check_song_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit int;
begin
  -- Lock the team row so concurrent inserts are counted one at a time.
  perform 1 from public.teams where id = new.team_id for update;
  v_limit := public.team_song_limit(new.team_id);
  if v_limit is not null and (
    select count(*) from public.songs where team_id = new.team_id and deleted_at is null and id <> new.id
  ) >= v_limit then
    raise exception 'song_limit_reached';
  end if;
  return new;
end;
$$;

create trigger songs_limit_insert
  before insert on public.songs
  for each row when (new.deleted_at is null) execute function public.check_song_limit();
create trigger songs_limit_restore
  before update of deleted_at on public.songs
  for each row when (old.deleted_at is not null and new.deleted_at is null) execute function public.check_song_limit();

-- ===== Defaults and audit =====
create function public.set_song_defaults() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end;
$$;

create function public.touch_row() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create function public.song_is_trashed(p_song uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.songs where id = p_song and deleted_at is not null);
$$;

create function public.set_section_defaults() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.song_is_trashed(new.song_id) then
    raise exception 'song_trashed';
  end if;
  select team_id into new.team_id from public.songs where id = new.song_id;
  new.created_by := coalesce(auth.uid(), new.created_by);
  select coalesce(max(position), 0) + 1 into new.position from public.sections where song_id = new.song_id;
  return new;
end;
$$;

create function public.guard_section_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.song_is_trashed(new.song_id) then
    raise exception 'song_trashed';
  end if;
  return new;
end;
$$;

create function public.set_lyric_defaults() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_song uuid;
begin
  select song_id, team_id into v_song, new.team_id from public.sections where id = new.section_id;
  if public.song_is_trashed(v_song) then
    raise exception 'song_trashed';
  end if;
  new.author_id := coalesce(auth.uid(), new.author_id);
  return new;
end;
$$;

create function public.guard_lyric_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.song_is_trashed((select song_id from public.sections where id = new.section_id)) then
    raise exception 'song_trashed';
  end if;
  return new;
end;
$$;

create trigger songs_defaults before insert on public.songs
  for each row execute function public.set_song_defaults();
create trigger songs_touch before update on public.songs
  for each row execute function public.touch_row();
create trigger sections_defaults before insert on public.sections
  for each row execute function public.set_section_defaults();
create trigger sections_touch before update on public.sections
  for each row execute function public.touch_row();
create trigger sections_guard before update on public.sections
  for each row execute function public.guard_section_update();
create trigger lyric_ideas_defaults before insert on public.lyric_ideas
  for each row execute function public.set_lyric_defaults();
create trigger lyric_ideas_touch before update on public.lyric_ideas
  for each row execute function public.touch_row();
create trigger lyric_ideas_guard before update on public.lyric_ideas
  for each row execute function public.guard_lyric_update();

-- ===== RPCs =====
create function public.trash_song(p_song uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team uuid;
begin
  select team_id into v_team from public.songs where id = p_song;
  if v_team is null or not public.is_team_owner(v_team) then
    raise exception 'not_owner';
  end if;
  update public.songs set deleted_at = now(), deleted_by = auth.uid()
  where id = p_song and deleted_at is null;
end;
$$;

create function public.restore_song(p_song uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_song public.songs%rowtype;
begin
  select * into v_song from public.songs where id = p_song;
  if not found or not public.is_team_owner(v_song.team_id) then
    raise exception 'not_owner';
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

create function public.move_section(p_section uuid, p_dir int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sec public.sections%rowtype;
  v_other public.sections%rowtype;
begin
  select * into v_sec from public.sections where id = p_section for update;
  if not found or not public.is_team_member(v_sec.team_id) then
    raise exception 'not_member';
  end if;
  if p_dir < 0 then
    select * into v_other from public.sections
    where song_id = v_sec.song_id and position < v_sec.position order by position desc limit 1 for update;
  else
    select * into v_other from public.sections
    where song_id = v_sec.song_id and position > v_sec.position order by position asc limit 1 for update;
  end if;
  if not found then
    return;
  end if;
  update public.sections set position = v_other.position where id = v_sec.id;
  update public.sections set position = v_sec.position where id = v_other.id;
end;
$$;

create function public.select_lyric(p_lyric uuid, p_selected boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lyric public.lyric_ideas%rowtype;
begin
  select * into v_lyric from public.lyric_ideas where id = p_lyric;
  if not found or not public.is_team_member(v_lyric.team_id) then
    raise exception 'not_member';
  end if;
  if p_selected then
    update public.lyric_ideas set is_selected = false
    where section_id = v_lyric.section_id and is_selected and id <> p_lyric;
  end if;
  update public.lyric_ideas set is_selected = p_selected where id = p_lyric and is_selected <> p_selected;
end;
$$;

revoke execute on function
  public.team_song_limit(uuid), public.trash_song(uuid), public.restore_song(uuid),
  public.move_section(uuid, int), public.select_lyric(uuid, boolean), public.song_is_trashed(uuid)
  from public, anon;
grant execute on function
  public.team_song_limit(uuid), public.trash_song(uuid), public.restore_song(uuid),
  public.move_section(uuid, int), public.select_lyric(uuid, boolean)
  to authenticated;

-- ===== RLS =====
alter table public.songs enable row level security;
alter table public.sections enable row level security;
alter table public.lyric_ideas enable row level security;

create policy songs_select on public.songs for select to authenticated
  using (public.is_team_member(team_id));
create policy songs_insert on public.songs for insert to authenticated
  with check (public.is_team_member(team_id));
create policy songs_update on public.songs for update to authenticated
  using (public.is_team_member(team_id) and deleted_at is null)
  with check (public.is_team_member(team_id));
revoke all on public.songs from anon, authenticated;
grant select on public.songs to authenticated;
grant insert (team_id, title) on public.songs to authenticated;
grant update (title, key, bpm, status) on public.songs to authenticated;

create policy sections_select on public.sections for select to authenticated
  using (public.is_team_member(team_id));
create policy sections_insert on public.sections for insert to authenticated
  with check (public.is_team_member(team_id));
create policy sections_update on public.sections for update to authenticated
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy sections_delete on public.sections for delete to authenticated
  using (created_by = auth.uid() or public.is_team_owner(team_id));
revoke all on public.sections from anon, authenticated;
grant select, delete on public.sections to authenticated;
grant insert (song_id, kind, label, chords) on public.sections to authenticated;
grant update (kind, label, chords, bars_per_chord) on public.sections to authenticated;

create policy lyric_ideas_select on public.lyric_ideas for select to authenticated
  using (public.is_team_member(team_id));
create policy lyric_ideas_insert on public.lyric_ideas for insert to authenticated
  with check (public.is_team_member(team_id));
create policy lyric_ideas_update on public.lyric_ideas for update to authenticated
  using (author_id = auth.uid() and public.is_team_member(team_id))
  with check (author_id = auth.uid());
create policy lyric_ideas_delete on public.lyric_ideas for delete to authenticated
  using (author_id = auth.uid() or public.is_team_owner(team_id));
revoke all on public.lyric_ideas from anon, authenticated;
grant select, delete on public.lyric_ideas to authenticated;
grant insert (section_id, body) on public.lyric_ideas to authenticated;
grant update (body) on public.lyric_ideas to authenticated;
