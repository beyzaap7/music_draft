-- pgTAP tests for the AI usage limit (Berlin day, reserve/finish, team_usage).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres): owner a1 + member a2 in free team Band; stranger a4 owns team Other.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Band', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000002', 'Other', '00000000-0000-0000-0000-0000000000a4');
insert into public.team_members (team_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a4', 'owner');
insert into public.songs (team_id, title, created_by) values
  ('10000000-0000-0000-0000-000000000001', 'Song', '00000000-0000-0000-0000-0000000000a1');

create temp table ids (n serial primary key, id uuid);
grant all on ids to authenticated;
grant usage on sequence ids_n_seq to authenticated;

-- ===== berlin_day =====
select is(public.berlin_day('2026-12-14 23:30:00+00'), '2026-12-15'::date, 'winter: 00:30 Berlin is the next day');
select is(public.berlin_day('2026-07-14 21:59:00+00'), '2026-07-14'::date, 'summer: 23:59 Berlin is the same day');

-- ===== reserve / finish =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into ids (id) select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') from generate_series(1, 10);
select is((select count(*)::int from ids), 10, 'ten reservations succeed');
select public.finish_ai_call(id, true) from ids where n <= 5;
select throws_ok($$ select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'ai_limit_reached', 'eleventh is refused while pending rows count');

select public.finish_ai_call((select id from ids where n = 6), false);
select is((select count(*)::int from public.ai_usage where id = (select id from ids where n = 6)), 0, 'failed call is released');
select lives_ok($$ select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') $$, 'freed slot can be reserved');
select throws_ok($$ select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'ai_limit_reached', 'full again');

select throws_ok($$ insert into public.ai_usage (team_id, user_id, day, status)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', current_date, 'ok') $$,
  '42501', null, 'direct insert is denied');

-- owner cannot finish the member's row
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.finish_ai_call((select id from ids where n = 7), true);
select is((select status from public.ai_usage where id = (select id from ids where n = 7)), 'pending', 'other user cannot finish a row');
reset role;

-- stale pending rows (older than 2 minutes) do not count
update public.ai_usage set created_at = now() - interval '3 minutes' where status = 'pending';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') $$, 'stale pending rows free their slots');

-- ===== team_usage =====
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'ai' ->> 'limit', '10', 'free AI limit 10');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'ai' ->> 'used', '5', 'only ok rows are used');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'songs' ->> 'used', '1', 'songs used');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'songs' ->> 'limit', '3', 'free song limit');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'storage' ->> 'limit', '524288000', 'free storage limit');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') ->> 'plan', 'free', 'plan');

-- ===== stranger =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.reserve_ai_call('10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'not_member', 'stranger cannot reserve');
select throws_ok($$ select public.team_usage('10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'not_member', 'stranger cannot read usage');
select is((select count(*)::int from public.ai_usage where team_id = '10000000-0000-0000-0000-000000000001'), 0, 'stranger sees no rows');
reset role;

-- ===== pro =====
update public.teams set plan = 'pro' where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'ai' ->> 'limit', '100', 'pro AI limit 100');
select is(public.team_usage('10000000-0000-0000-0000-000000000001') -> 'songs' ->> 'limit', null, 'pro songs unlimited');
select is((select count(*)::int from public.ai_usage where team_id = '10000000-0000-0000-0000-000000000001') > 0, true, 'member sees own team rows');
reset role;

select * from finish();
rollback;
