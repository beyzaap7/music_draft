-- Recordings (audio in the private "recordings" bucket), comments, storage limits, cleanup queue.

-- ===== Tables =====
create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  storage_path text not null unique,
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_sec numeric(6, 1) not null check (duration_sec > 0 and duration_sec <= 600),
  label text check (char_length(label) <= 60),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recordings_section_idx on public.recordings (section_id);
create index recordings_team_idx on public.recordings (team_id);
create unique index recordings_one_selected on public.recordings (section_id) where is_selected;

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  recording_id uuid references public.recordings (id) on delete cascade,
  at_sec numeric(6, 1) check (at_sec >= 0 and at_sec <= 600),
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  check (at_sec is null or recording_id is not null)
);
create index comments_section_idx on public.comments (section_id);
create index comments_team_idx on public.comments (team_id);

-- Paths of deleted recordings whose storage objects still have to be removed (service role drains it).
create table public.storage_cleanup (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table public.storage_cleanup enable row level security;
revoke all on public.storage_cleanup from anon, authenticated;

-- ===== Storage bucket =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 26214400,
  array['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/ogg']);

-- ===== Helpers =====
create function public.team_storage_limit_internal(p_team uuid) returns bigint
language sql stable security definer set search_path = ''
as $$
  select case when plan = 'free' then 524288000::bigint else null end from public.teams where id = p_team;
$$;

create function public.team_storage_limit(p_team uuid) returns bigint
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_team_member(p_team) then
    raise exception 'not_member';
  end if;
  return public.team_storage_limit_internal(p_team);
end;
$$;

-- Bytes counted against the team: ready recordings plus pending uploads younger than 24 h.
create function public.team_storage_used(p_team uuid, p_exclude uuid default null) returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(size_bytes), 0)::bigint from public.recordings
  where team_id = p_team and id is distinct from p_exclude
    and (status = 'ready' or created_at > now() - interval '24 hours');
$$;

create function public.recording_ext(p_mime text) returns text
language sql immutable set search_path = ''
as $$
  select case p_mime
    when 'audio/webm' then 'webm'
    when 'audio/mp4' then 'm4a'
    when 'audio/x-m4a' then 'm4a'
    when 'audio/aac' then 'm4a'
    when 'audio/mpeg' then 'mp3'
    when 'audio/wav' then 'wav'
    when 'audio/x-wav' then 'wav'
    when 'audio/ogg' then 'ogg'
  end;
$$;

-- Storage policy helpers (bypass recordings RLS so the policies stay simple).
create function public.can_upload_recording(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.recordings
    where storage_path = p_name and author_id = auth.uid() and status = 'pending'
      and created_at > now() - interval '24 hours'
  );
$$;

create function public.can_read_recording(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.recordings r
    where r.storage_path = p_name and public.is_team_member(r.team_id)
      and (r.status = 'ready' or r.author_id = auth.uid())
  );
$$;

-- ===== RPCs =====
-- p_id: the device's take id, so a repeated begin (retry, second tab) returns the same recording.
create function public.begin_recording(p_section uuid, p_size bigint, p_duration numeric, p_mime text, p_label text,
  p_id uuid default null)
returns table (id uuid, storage_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_sec public.sections%rowtype;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_existing public.recordings%rowtype;
  v_path text;
  v_limit bigint;
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
begin
  select * into v_sec from public.sections s where s.id = p_section;
  if not found or not public.is_team_member(v_sec.team_id) then
    raise exception using errcode = '42501', message = 'not_member';
  end if;
  if public.song_is_trashed(v_sec.song_id) then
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
  perform 1 from public.teams t where t.id = v_sec.team_id for update;

  select * into v_existing from public.recordings r where r.id = v_id;
  if found then
    if v_existing.author_id is distinct from auth.uid() or v_existing.section_id <> v_sec.id then
      raise exception 'not_author';
    end if;
    if v_existing.status = 'ready' or v_existing.created_at > now() - interval '24 hours' then
      return query select v_existing.id, v_existing.storage_path;
      return;
    end if;
  end if;

  v_limit := public.team_storage_limit_internal(v_sec.team_id);
  if v_limit is not null and public.team_storage_used(v_sec.team_id, v_id) + p_size > v_limit then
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

  v_path := v_sec.team_id || '/' || v_sec.song_id || '/' || v_id || '.' || public.recording_ext(p_mime);
  insert into public.recordings (id, section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, label)
  values (v_id, v_sec.id, v_sec.team_id, v_sec.song_id, auth.uid(), v_path, p_mime, p_size, round(p_duration, 1), v_label);
  return query select v_id, v_path;
end;
$$;

-- Marks an uploaded recording ready. A limit failure leaves the row pending: it expires after 24 h.
create function public.finish_recording(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_rec public.recordings%rowtype;
  v_size bigint;
  v_limit bigint;
begin
  select * into v_rec from public.recordings where id = p_id for update;
  if not found or v_rec.author_id is distinct from auth.uid() then
    raise exception 'not_author';
  end if;
  if v_rec.status = 'ready' then
    return;
  end if;
  select (o.metadata ->> 'size')::bigint into v_size
  from storage.objects o where o.bucket_id = 'recordings' and o.name = v_rec.storage_path;
  if v_size is null then
    raise exception 'upload_missing';
  end if;
  if v_size > 26214400 then
    raise exception 'recording_too_large';
  end if;
  perform 1 from public.teams t where t.id = v_rec.team_id for update;
  v_limit := public.team_storage_limit_internal(v_rec.team_id);
  if v_limit is not null and public.team_storage_used(v_rec.team_id, v_rec.id) + v_size > v_limit then
    raise exception 'storage_limit_reached';
  end if;
  update public.recordings set status = 'ready', size_bytes = greatest(v_size, 1), updated_at = now() where id = p_id;
end;
$$;

create function public.select_recording(p_id uuid, p_selected boolean) returns void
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
    where section_id = v_rec.section_id and is_selected and id <> p_id;
  end if;
  update public.recordings set is_selected = p_selected, updated_at = now()
  where id = p_id and is_selected <> p_selected;
end;
$$;

-- Supabase grants EXECUTE to authenticated by default: internal helpers revoke it explicitly.
revoke execute on function
  public.team_storage_limit_internal(uuid), public.team_storage_used(uuid, uuid), public.recording_ext(text)
  from public, anon, authenticated;
revoke execute on function
  public.can_upload_recording(text), public.can_read_recording(text),
  public.team_storage_limit(uuid), public.begin_recording(uuid, bigint, numeric, text, text, uuid),
  public.finish_recording(uuid), public.select_recording(uuid, boolean)
  from public, anon;
grant execute on function
  public.can_upload_recording(text), public.can_read_recording(text),
  public.team_storage_limit(uuid), public.begin_recording(uuid, bigint, numeric, text, text, uuid),
  public.finish_recording(uuid), public.select_recording(uuid, boolean)
  to authenticated;

-- ===== Comment defaults =====
create function public.set_comment_defaults() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_song uuid;
begin
  select s.team_id, s.song_id into new.team_id, v_song from public.sections s where s.id = new.section_id;
  if public.song_is_trashed(v_song) then
    raise exception 'song_trashed';
  end if;
  if new.recording_id is not null and not exists (
    select 1 from public.recordings where id = new.recording_id and section_id = new.section_id and status = 'ready'
  ) then
    raise exception 'recording_not_in_section';
  end if;
  new.author_id := coalesce(auth.uid(), new.author_id);
  return new;
end;
$$;
create trigger comments_defaults before insert on public.comments
  for each row execute function public.set_comment_defaults();

-- ===== Cleanup queue =====
create function public.enqueue_recording_cleanup() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.storage_cleanup (path) values (old.storage_path) on conflict do nothing;
  return old;
end;
$$;
create trigger recordings_cleanup after delete on public.recordings
  for each row execute function public.enqueue_recording_cleanup();

-- ===== Section delete also protects others' recordings and comments =====
create or replace function public.guard_section_delete() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- auth.uid() is null for system deletes (trash purge cascades), which are allowed.
  if auth.uid() is not null and not public.is_team_owner(old.team_id) and (
    exists (select 1 from public.lyric_ideas where section_id = old.id and author_id <> auth.uid())
    or exists (select 1 from public.recordings where section_id = old.id and author_id <> auth.uid())
    or exists (select 1 from public.comments where section_id = old.id and author_id <> auth.uid())
  ) then
    raise exception 'section_has_others_lyrics';
  end if;
  return old;
end;
$$;

-- ===== RLS =====
alter table public.recordings enable row level security;
alter table public.comments enable row level security;

create policy recordings_select on public.recordings for select to authenticated
  using (public.is_team_member(team_id) and (status = 'ready' or author_id = auth.uid()));
create policy recordings_delete on public.recordings for delete to authenticated
  using (public.is_team_member(team_id) and (author_id = auth.uid() or public.is_team_owner(team_id)));
revoke all on public.recordings from anon, authenticated;
grant select, delete on public.recordings to authenticated;

create policy comments_select on public.comments for select to authenticated
  using (public.is_team_member(team_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (public.is_team_member(team_id));
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_team_member(team_id) and (author_id = auth.uid() or public.is_team_owner(team_id)));
revoke all on public.comments from anon, authenticated;
grant select, delete on public.comments to authenticated;
grant insert (section_id, recording_id, at_sec, body) on public.comments to authenticated;

create policy recordings_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and public.can_read_recording(name));
create policy recordings_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recordings' and public.can_upload_recording(name));

-- ===== Activity =====
alter table public.activity drop constraint activity_verb_check;
alter table public.activity add constraint activity_verb_check check (verb in (
  'song_created', 'song_trashed', 'song_restored',
  'section_added', 'chords_updated', 'lyric_added', 'lyric_selected',
  'recording_added', 'recording_selected', 'comment_added'));

create function public.log_recording_activity() returns trigger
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
  values (new.team_id, auth.uid(), v_verb, new.song_id, public.section_target(new.section_id));
  return new;
end;
$$;
create trigger recordings_activity after update of status, is_selected on public.recordings
  for each row execute function public.log_recording_activity();

create function public.log_comment_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.activity (team_id, actor_id, verb, song_id, target)
  select new.team_id, auth.uid(), 'comment_added', s.song_id, public.section_target(s.id)
  from public.sections s where s.id = new.section_id;
  return new;
end;
$$;
create trigger comments_activity after insert on public.comments
  for each row execute function public.log_comment_activity();

revoke execute on function
  public.set_comment_defaults(), public.enqueue_recording_cleanup(),
  public.log_recording_activity(), public.log_comment_activity()
  from public, anon, authenticated;

-- ===== Realtime and expiry =====
alter publication supabase_realtime add table public.recordings, public.comments;

select cron.schedule('purge-pending-recordings', '23 * * * *',
  $$delete from public.recordings where status = 'pending' and created_at < now() - interval '24 hours'$$);
