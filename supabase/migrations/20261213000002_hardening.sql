-- Hardening: invite dedupe and daily cap, column-level write rules, null-email users.

-- ===== Invites: dedupe and per-team daily cap =====
create function public.check_invite_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.team_members m join auth.users u on u.id = m.user_id
    where m.team_id = new.team_id and lower(u.email) = lower(new.email::text)
  ) then
    raise exception 'invite_already_member';
  end if;
  if exists (
    select 1 from public.invites
    where team_id = new.team_id and lower(email::text) = lower(new.email::text)
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'invite_pending';
  end if;
  if (select count(*) from public.invites
      where team_id = new.team_id and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'invite_rate_limited';
  end if;
  return new;
end;
$$;

create trigger invites_before_insert
  before insert on public.invites
  for each row execute function public.check_invite_insert();

-- ===== Invites: clients may only set the basic fields and revoke =====
revoke insert, update on public.invites from authenticated;
grant insert (team_id, email, invited_by) on public.invites to authenticated;
grant update (revoked_at) on public.invites to authenticated;

-- ===== Profiles: only display_name and last_team_id (own teams only) =====
alter table public.profiles
  add constraint profiles_display_name_len check (display_name is null or char_length(display_name) <= 60);

revoke update on public.profiles from authenticated;
grant update (display_name, last_team_id) on public.profiles to authenticated;

drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and (last_team_id is null or public.is_team_member(last_team_id)));

-- ===== accept_invite: a user without an email can never match =====
create or replace function public.accept_invite(p_token uuid) returns uuid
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
  if v_email is null or lower(v_email) <> lower(v_inv.email::text) then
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
