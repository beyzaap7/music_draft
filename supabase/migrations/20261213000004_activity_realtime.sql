-- Activity log (written by triggers only), realtime publication, daily trash purge.

create table public.activity (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  verb text not null check (verb in (
    'song_created', 'song_trashed', 'song_restored',
    'section_added', 'chords_updated', 'lyric_added', 'lyric_selected')),
  song_id uuid references public.songs (id) on delete set null,
  target jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_team_idx on public.activity (team_id, created_at desc);

alter table public.activity enable row level security;
create policy activity_select on public.activity for select to authenticated
  using (public.is_team_member(team_id));
revoke all on public.activity from anon, authenticated;
grant select on public.activity to authenticated;

-- ===== Writers =====
create function public.section_target(p_section uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('song_title', s.title, 'section_id', x.id, 'kind', x.kind, 'label', x.label)
  from public.sections x join public.songs s on s.id = x.song_id
  where x.id = p_section;
$$;

create function public.log_song_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_verb text;
begin
  if tg_op = 'INSERT' then
    v_verb := 'song_created';
  elsif old.deleted_at is null and new.deleted_at is not null then
    v_verb := 'song_trashed';
  elsif old.deleted_at is not null and new.deleted_at is null then
    v_verb := 'song_restored';
  else
    return null;
  end if;
  insert into public.activity (team_id, actor_id, verb, song_id, target)
  values (new.team_id, auth.uid(), v_verb, new.id, jsonb_build_object('song_title', new.title));
  return null;
end;
$$;

create function public.log_section_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.activity (team_id, actor_id, verb, song_id, target)
    values (new.team_id, auth.uid(), 'section_added', new.song_id, public.section_target(new.id));
  elsif old.chords is distinct from new.chords and not exists (
    -- Typing autosaves often: one entry per user and section per 10 minutes.
    select 1 from public.activity
    where team_id = new.team_id and verb = 'chords_updated' and actor_id is not distinct from auth.uid()
      and target ->> 'section_id' = new.id::text and created_at > now() - interval '10 minutes'
  ) then
    insert into public.activity (team_id, actor_id, verb, song_id, target)
    values (new.team_id, auth.uid(), 'chords_updated', new.song_id, public.section_target(new.id));
  end if;
  return null;
end;
$$;

create function public.log_lyric_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_verb text;
begin
  if tg_op = 'INSERT' then
    v_verb := 'lyric_added';
  elsif not old.is_selected and new.is_selected then
    v_verb := 'lyric_selected';
  else
    return null;
  end if;
  insert into public.activity (team_id, actor_id, verb, song_id, target)
  select new.team_id, auth.uid(), v_verb, x.song_id, public.section_target(x.id)
  from public.sections x where x.id = new.section_id;
  return null;
end;
$$;

create trigger songs_activity after insert or update of deleted_at on public.songs
  for each row execute function public.log_song_activity();
create trigger sections_activity after insert or update of chords on public.sections
  for each row execute function public.log_section_activity();
create trigger lyric_ideas_activity after insert or update of is_selected on public.lyric_ideas
  for each row execute function public.log_lyric_activity();

-- ===== Trash purge =====
create function public.purge_trash() returns void
language sql security definer set search_path = ''
as $$
  delete from public.songs where deleted_at < now() - interval '30 days';
$$;

revoke execute on function public.purge_trash(), public.section_target(uuid) from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('purge-trash', '17 3 * * *', 'select public.purge_trash()');

-- ===== Realtime =====
alter publication supabase_realtime add table public.songs, public.sections, public.lyric_ideas, public.activity;
