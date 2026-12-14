-- AI usage: per-team daily limit of successful AI answers, day boundary Europe/Berlin.
-- A call reserves a 'pending' row first (counted for 2 minutes so parallel clicks cannot overrun
-- the limit), then finishes it: success → 'ok', failure → the row is deleted (not counted).

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  status text not null check (status in ('pending', 'ok')),
  created_at timestamptz not null default now()
);
create index ai_usage_team_day on public.ai_usage (team_id, day);

alter table public.ai_usage enable row level security;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (public.is_team_member(team_id));
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

create function public.berlin_day(ts timestamptz) returns date
language sql immutable set search_path = ''
as $$
  select (ts at time zone 'Europe/Berlin')::date;
$$;

create function public.team_ai_limit_internal(p_team uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select case plan when 'pro' then 100 else 10 end from public.teams where id = p_team;
$$;

create function public.reserve_ai_call(p_team uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date := public.berlin_day(now());
  v_used int;
  v_id uuid;
begin
  if not public.is_team_member(p_team) then
    raise exception 'not_member';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || p_team::text));
  select count(*) into v_used from public.ai_usage
  where team_id = p_team and day = v_day
    and (status = 'ok' or created_at > now() - interval '2 minutes');
  if v_used >= public.team_ai_limit_internal(p_team) then
    raise exception 'ai_limit_reached';
  end if;
  insert into public.ai_usage (team_id, user_id, day, status)
  values (p_team, auth.uid(), v_day, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;

create function public.finish_ai_call(p_id uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_ok then
    update public.ai_usage set status = 'ok' where id = p_id and user_id = auth.uid() and status = 'pending';
  else
    delete from public.ai_usage where id = p_id and user_id = auth.uid() and status = 'pending';
  end if;
end;
$$;

create function public.team_usage(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_team_member(p_team) then
    raise exception 'not_member';
  end if;
  return jsonb_build_object(
    'plan', (select plan from public.teams where id = p_team),
    'songs', jsonb_build_object(
      'used', (select count(*) from public.songs where team_id = p_team and deleted_at is null),
      'limit', public.team_song_limit(p_team)),
    'storage', jsonb_build_object(
      'used', public.team_storage_used(p_team),
      'limit', public.team_storage_limit_internal(p_team)),
    'ai', jsonb_build_object(
      'used', (select count(*) from public.ai_usage
               where team_id = p_team and day = public.berlin_day(now()) and status = 'ok'),
      'limit', public.team_ai_limit_internal(p_team)));
end;
$$;

-- Supabase grants EXECUTE to authenticated by default: internal helpers revoke it explicitly.
revoke execute on function public.team_ai_limit_internal(uuid) from public, anon, authenticated;
revoke execute on function
  public.berlin_day(timestamptz), public.reserve_ai_call(uuid), public.finish_ai_call(uuid, boolean), public.team_usage(uuid)
  from public, anon;
grant execute on function
  public.berlin_day(timestamptz), public.reserve_ai_call(uuid), public.finish_ai_call(uuid, boolean), public.team_usage(uuid)
  to authenticated;
