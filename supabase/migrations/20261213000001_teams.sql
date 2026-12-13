-- Teams, members, invites, profiles with RLS and RPCs.
create extension if not exists citext with schema extensions;

-- ===== Tables =====
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  last_team_id uuid
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  owner_id uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.profiles
  add constraint profiles_last_team_fk foreign key (last_team_id) references public.teams (id) on delete set null;

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  role_label text,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  email extensions.citext not null,
  token uuid not null unique default gen_random_uuid(),
  invited_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked_at timestamptz,
  accepted_at timestamptz
);
create index invites_team_idx on public.invites (team_id);

-- ===== Helper functions =====
create function public.is_team_member(team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.team_members where team_id = team and user_id = auth.uid());
$$;

create function public.is_team_owner(team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.team_members where team_id = team and user_id = auth.uid() and role = 'owner');
$$;

create function public.shares_team_with(other uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members a
    join public.team_members b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- ===== Profile on signup =====
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== RPCs =====
create function public.create_team(p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_team uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  insert into public.teams (name, owner_id) values (trim(p_name), v_uid) returning id into v_team;
  insert into public.team_members (team_id, user_id, role) values (v_team, v_uid, 'owner');
  update public.profiles set last_team_id = v_team where id = v_uid;
  return v_team;
end;
$$;

create function public.accept_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_inv from public.invites where token = p_token for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'invite_revoked';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'invite_used';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'invite_expired';
  end if;
  select email into v_email from auth.users where id = v_uid;
  if lower(v_email) <> lower(v_inv.email::text) then
    raise exception 'invite_email_mismatch';
  end if;

  insert into public.team_members (team_id, user_id, role)
  values (v_inv.team_id, v_uid, 'member')
  on conflict (team_id, user_id) do nothing;
  update public.invites set accepted_at = now() where id = v_inv.id;
  update public.profiles set last_team_id = v_inv.team_id where id = v_uid;
  return v_inv.team_id;
end;
$$;

-- Read-only check for the invite page: {team_name, error} where error is null when joinable.
create function public.peek_invite(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_inv public.invites%rowtype;
  v_email text;
  v_team text;
  v_error text;
begin
  select * into v_inv from public.invites where token = p_token;
  if not found then
    return jsonb_build_object('team_name', null, 'error', 'invite_not_found');
  end if;
  select email into v_email from auth.users where id = auth.uid();
  select name into v_team from public.teams where id = v_inv.team_id;
  v_error := case
    when v_inv.revoked_at is not null then 'invite_revoked'
    when v_inv.accepted_at is not null then 'invite_used'
    when v_inv.expires_at < now() then 'invite_expired'
    when v_email is null or lower(v_email) <> lower(v_inv.email::text) then 'invite_email_mismatch'
  end;
  return jsonb_build_object('team_name', v_team, 'error', v_error);
end;
$$;

create function public.remove_member(p_team uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_team_owner(p_team) then
    raise exception 'not_owner';
  end if;
  if exists (select 1 from public.team_members where team_id = p_team and user_id = p_user and role = 'owner') then
    raise exception 'cannot_remove_owner';
  end if;
  delete from public.team_members where team_id = p_team and user_id = p_user;
  update public.profiles set last_team_id = null where id = p_user and last_team_id = p_team;
end;
$$;

-- Lock down function execution to signed-in users.
revoke execute on function public.create_team(text), public.accept_invite(uuid), public.peek_invite(uuid), public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.create_team(text), public.accept_invite(uuid), public.peek_invite(uuid), public.remove_member(uuid, uuid) to authenticated;

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.invites enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_team_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, delete on public.profiles from anon, authenticated;

-- teams: members read; owner may only change name
create policy teams_select on public.teams for select to authenticated
  using (public.is_team_member(id));
create policy teams_update on public.teams for update to authenticated
  using (public.is_team_owner(id)) with check (public.is_team_owner(id));
revoke insert, update, delete on public.teams from anon, authenticated;
grant update (name) on public.teams to authenticated;

-- team_members: read within team; members may edit own role_label; writes otherwise via RPC
create policy team_members_select on public.team_members for select to authenticated
  using (public.is_team_member(team_id));
create policy team_members_update_label on public.team_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on public.team_members from anon, authenticated;
grant update (role_label) on public.team_members to authenticated;

-- invites: owner only
create policy invites_select on public.invites for select to authenticated
  using (public.is_team_owner(team_id));
create policy invites_insert on public.invites for insert to authenticated
  with check (public.is_team_owner(team_id) and invited_by = auth.uid());
create policy invites_update on public.invites for update to authenticated
  using (public.is_team_owner(team_id)) with check (public.is_team_owner(team_id));
revoke delete on public.invites from anon, authenticated;
revoke all on public.invites from anon;
