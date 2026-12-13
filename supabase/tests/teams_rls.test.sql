-- pgTAP tests for teams, members, invites: RLS and RPCs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- Fixture users (profiles are created by trigger).
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com');

select is((select count(*)::int from public.profiles where id::text like '00000000-0000-0000-0000-0000000000a%'), 4, 'auth.users insert creates profiles');

-- ===== Owner creates and edits a team =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","email":"owner@example.com"}', true);

select lives_ok($$ select public.create_team('Band') $$, 'create_team succeeds');
select is((select role from public.team_members where user_id = auth.uid()), 'owner', 'creator becomes owner');
select ok(public.is_team_owner((select id from public.teams where name = 'Band')), 'is_team_owner true for creator');
select throws_ok($$ update public.teams set plan = 'pro' $$, '42501', null, 'owner cannot change plan');
select lives_ok($$ update public.teams set name = 'Band X' where name = 'Band' $$, 'owner can rename team');
select is((select name from public.teams), 'Band X', 'rename applied');
select lives_ok(
  $$ insert into public.invites (team_id, email, invited_by) select id, 'member@example.com', auth.uid() from public.teams $$,
  'owner can create invite');

-- Fixture invites with known tokens (as postgres).
reset role;
select set_config('test.team', (select id::text from public.teams where name = 'Band X'), true);
select set_config('test.token', (select token::text from public.invites where email = 'member@example.com'), true);
insert into public.invites (team_id, email, invited_by, token, expires_at)
  values (current_setting('test.team')::uuid, 'other@example.com', '00000000-0000-0000-0000-0000000000a1',
          '00000000-0000-0000-0000-0000000000e1', now() - interval '1 day');
insert into public.invites (team_id, email, invited_by, token, revoked_at)
  values (current_setting('test.team')::uuid, 'other@example.com', '00000000-0000-0000-0000-0000000000a1',
          '00000000-0000-0000-0000-0000000000e2', now());

-- ===== Stranger =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated","email":"stranger@example.com"}', true);
select is_empty($$ select * from public.teams $$, 'non-member cannot see team');
select is_empty($$ select * from public.team_members $$, 'non-member cannot see members');

-- ===== Other user: wrong email, expired, revoked, not found =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated","email":"other@example.com"}', true);
select throws_ok(format('select public.accept_invite(%L)', current_setting('test.token')), 'P0001', 'invite_email_mismatch', 'wrong email rejected');
select throws_ok($$ select public.accept_invite('00000000-0000-0000-0000-0000000000e1') $$, 'P0001', 'invite_expired', 'expired invite rejected');
select throws_ok($$ select public.accept_invite('00000000-0000-0000-0000-0000000000e2') $$, 'P0001', 'invite_revoked', 'revoked invite rejected');
select throws_ok($$ select public.accept_invite('00000000-0000-0000-0000-0000000000ff') $$, 'P0001', 'invite_not_found', 'unknown token rejected');
select is(public.peek_invite('00000000-0000-0000-0000-0000000000e2') ->> 'error', 'invite_revoked', 'peek_invite reports revoked');

-- ===== Member accepts =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated","email":"member@example.com"}', true);
select is(public.peek_invite(current_setting('test.token')::uuid) ->> 'team_name', 'Band X', 'peek_invite returns team name');
select is(public.accept_invite(current_setting('test.token')::uuid), current_setting('test.team')::uuid, 'accept_invite returns team id');
select is((select role from public.team_members where user_id = auth.uid()), 'member', 'membership created as member');
select throws_ok(format('select public.accept_invite(%L)', current_setting('test.token')), 'P0001', 'invite_used', 'second use rejected');
select throws_ok(
  format('insert into public.invites (team_id, email, invited_by) values (%L, %L, auth.uid())', current_setting('test.team'), 'x@example.com'),
  '42501', null, 'member cannot create invite');
select throws_ok(
  format('select public.remove_member(%L, %L)', current_setting('test.team'), '00000000-0000-0000-0000-0000000000a1'),
  'P0001', 'not_owner', 'member cannot remove others');

reset role;
select isnt((select accepted_at from public.invites where token = current_setting('test.token')::uuid), null, 'accepted_at set');

-- ===== Owner removes =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","email":"owner@example.com"}', true);
select is((select count(*)::int from public.profiles), 2, 'owner sees own and teammate profiles only');
select throws_ok(
  format('select public.remove_member(%L, %L)', current_setting('test.team'), '00000000-0000-0000-0000-0000000000a1'),
  'P0001', 'cannot_remove_owner', 'owner cannot remove self');
select lives_ok(
  format('select public.remove_member(%L, %L)', current_setting('test.team'), '00000000-0000-0000-0000-0000000000a2'),
  'owner removes member');
select is((select count(*)::int from public.team_members), 1, 'member removed');

select * from finish();
rollback;
