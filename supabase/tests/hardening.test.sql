-- pgTAP tests for invite limits, column-level write rules and null-email users.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'howner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hmember@example.com'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hforeign@example.com'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null);

-- Foreign team (owned by b3).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated"}', true);
select set_config('test.foreign', public.create_team('Foreign')::text, true);

-- Owner team with member b2.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select set_config('test.team', public.create_team('Home')::text, true);
reset role;
insert into public.team_members (team_id, user_id, role) values (current_setting('test.team')::uuid, '00000000-0000-0000-0000-0000000000b2', 'member');
insert into public.invites (team_id, email, invited_by, token)
  values (current_setting('test.team')::uuid, 'pending@example.com', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1');
insert into public.invites (team_id, email, invited_by, token)
  values (current_setting('test.team')::uuid, 'x@example.com', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d2');

-- ===== Invite dedupe and cap (as owner) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  format('insert into public.invites (team_id, email, invited_by) values (%L, %L, auth.uid())', current_setting('test.team'), 'PENDING@example.com'),
  'P0001', 'invite_pending', 'open invite for same email rejected');
select throws_ok(
  format('insert into public.invites (team_id, email, invited_by) values (%L, %L, auth.uid())', current_setting('test.team'), 'hmember@example.com'),
  'P0001', 'invite_already_member', 'inviting an existing member rejected');

-- ===== Invite columns =====
select throws_ok($$ update public.invites set accepted_at = now() $$, '42501', null, 'owner cannot set accepted_at');
select throws_ok($$ update public.invites set expires_at = now() + interval '1 year' $$, '42501', null, 'owner cannot extend expiry');
select lives_ok($$ update public.invites set revoked_at = now() where token = '00000000-0000-0000-0000-0000000000d1' $$, 'owner can revoke');

-- Cap: 20 invites per team per 24h.
reset role;
insert into public.invites (team_id, email, invited_by)
  select current_setting('test.team')::uuid, 'bulk' || g || '@example.com', '00000000-0000-0000-0000-0000000000b1' from generate_series(1, 18) g;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  format('insert into public.invites (team_id, email, invited_by) values (%L, %L, auth.uid())', current_setting('test.team'), 'one-more@example.com'),
  'P0001', 'invite_rate_limited', '21st invite in a day rejected');

-- ===== Profiles =====
select throws_ok(
  format('update public.profiles set last_team_id = %L where id = auth.uid()', current_setting('test.foreign')),
  '42501', null, 'cannot point last_team_id at a foreign team');
select lives_ok(
  format('update public.profiles set last_team_id = %L where id = auth.uid()', current_setting('test.team')),
  'can point last_team_id at own team');
select throws_ok($$ update public.profiles set display_name = repeat('x', 61) where id = auth.uid() $$, '23514', null, 'display_name capped at 60');
select throws_ok($$ update public.profiles set id = gen_random_uuid() where id = auth.uid() $$, '42501', null, 'cannot change profile id');

-- ===== Null-email user cannot accept =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated"}', true);
select throws_ok($$ select public.accept_invite('00000000-0000-0000-0000-0000000000d2') $$, 'P0001', 'invite_email_mismatch', 'user without email rejected');

select * from finish();
rollback;
