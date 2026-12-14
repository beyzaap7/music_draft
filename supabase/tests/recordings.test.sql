-- pgTAP tests for recordings, comments and the recordings storage bucket.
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
insert into public.songs (id, team_id, title, created_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Song', '00000000-0000-0000-0000-0000000000a1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Trashed', '00000000-0000-0000-0000-0000000000a1');
insert into public.sections (id, song_id, kind, created_by) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'verse', '00000000-0000-0000-0000-0000000000a2'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'chorus', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 'verse', '00000000-0000-0000-0000-0000000000a1');
update public.songs set deleted_at = now() where id = '20000000-0000-0000-0000-000000000002';

create temp table ids (name text primary key, id uuid, path text);
grant all on ids to authenticated;

-- ===== begin_recording =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into ids select 'r1', id, storage_path
  from public.begin_recording('30000000-0000-0000-0000-000000000001', 1000, 12.5, 'audio/webm', null);
select is((select count(*)::int from ids), 1, 'member begins a recording');
select is((select path from ids where name = 'r1'),
  '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/' || (select id from ids where name = 'r1') || '.webm',
  'path is team/song/id.ext');
select is((select status from public.recordings where id = (select id from ids where name = 'r1')), 'pending', 'starts pending');
select is((select author_id from public.recordings where id = (select id from ids where name = 'r1')),
  '00000000-0000-0000-0000-0000000000a2'::uuid, 'author is caller');
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 26214401, 10, 'audio/webm', null) $$,
  'P0001', 'recording_too_large', 'over 25 MB rejected');
select lives_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 26214400, 600, 'audio/mp4', 'x') $$,
  'exactly 25 MB and 600 s accepted');
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 1000, 600.1, 'audio/webm', null) $$,
  'P0001', 'recording_too_long', 'over 600 s rejected');
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 1000, 10, 'video/mp4', null) $$,
  'P0001', 'unsupported_format', 'non-audio mime rejected');
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000003', 1000, 10, 'audio/webm', null) $$,
  'P0001', 'song_trashed', 'trashed song rejected');
select throws_ok($$ insert into public.recordings (section_id, storage_path, mime, size_bytes, duration_sec)
  values ('30000000-0000-0000-0000-000000000001', 'x', 'audio/webm', 1, 1) $$, '42501', null, 'no direct insert');

-- Owner does not see a2's pending row.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is_empty($$ select 1 from public.recordings where id = (select id from ids where name = 'r1') $$, 'others do not see pending rows');

-- Stranger.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 1000, 10, 'audio/webm', null) $$,
  '42501', null, 'stranger cannot begin in another team');

-- ===== Storage objects =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata)
  values ('recordings', (select path from ids where name = 'r1'), '{"size": 900, "mimetype": "audio/webm"}') $$,
  'author uploads to own pending path');
select throws_ok($$ insert into storage.objects (bucket_id, name, metadata)
  values ('recordings', '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/rogue.webm', '{"size": 1}') $$,
  '42501', null, 'upload without a pending row rejected');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select is_empty($$ select 1 from storage.objects where bucket_id = 'recordings' $$, 'stranger cannot read team audio');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select throws_ok($$ delete from storage.objects where bucket_id = 'recordings' $$, '42501', null, 'users cannot delete objects directly');

-- ===== finish_recording =====
insert into ids select 'r2', id, storage_path
  from public.begin_recording('30000000-0000-0000-0000-000000000001', 500, 3, 'audio/mpeg', 'Gitar');
select throws_ok(format('select public.finish_recording(%L)', (select id from ids where name = 'r2')),
  'P0001', 'upload_missing', 'finish before upload rejected');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok(format('select public.finish_recording(%L)', (select id from ids where name = 'r1')),
  'P0001', 'not_author', 'only the author finishes');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok(format('select public.finish_recording(%L)', (select id from ids where name = 'r1')), 'author finishes');
select is((select status from public.recordings where id = (select id from ids where name = 'r1')), 'ready', 'now ready');
select is((select size_bytes from public.recordings where id = (select id from ids where name = 'r1')), 900::bigint,
  'size taken from the stored object');
select ok(exists(select 1 from public.activity where verb = 'recording_added'), 'activity recording_added');

-- Owner and the member read the object now.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'recordings'), 1, 'member reads ready team audio');

-- ===== select_recording =====
reset role;
insert into public.recordings (id, section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, status)
values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'seed/one.webm', 'audio/webm', 100, 5, 'ready');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok(format('select public.select_recording(%L, true)', (select id from ids where name = 'r1')), 'select one');
select lives_ok($$ select public.select_recording('40000000-0000-0000-0000-000000000001', true) $$, 'select another');
select is((select count(*)::int from public.recordings where section_id = '30000000-0000-0000-0000-000000000001' and is_selected), 1,
  'exactly one selected per section');
select ok(exists(select 1 from public.activity where verb = 'recording_selected'), 'activity recording_selected');
select throws_ok(format('select public.select_recording(%L, true)', (select id from ids where name = 'r2')),
  'P0001', 'not_ready', 'pending row cannot be selected');
select throws_ok($$ update public.recordings set is_selected = true $$, '42501', null, 'no direct update');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.select_recording('40000000-0000-0000-0000-000000000001', false) $$,
  'P0001', 'not_member', 'stranger cannot select');

-- ===== Storage limit =====
reset role;
insert into public.recordings (section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, status)
values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-0000000000a1', 'seed/big.webm', 'audio/webm',
  524288000 - 500 - (select coalesce(sum(size_bytes), 0) from public.recordings
    where team_id = '10000000-0000-0000-0000-000000000001' and (status = 'ready' or created_at > now() - interval '24 hours')),
  5, 'ready');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 1000, 10, 'audio/webm', null) $$,
  'P0001', 'storage_limit_reached', 'over the team storage limit rejected');
insert into ids select 'p1', id, storage_path
  from public.begin_recording('30000000-0000-0000-0000-000000000001', 400, 10, 'audio/webm', null);
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 400, 10, 'audio/webm', null) $$,
  'P0001', 'storage_limit_reached', 'pending uploads count toward the limit');
reset role;
update public.recordings set created_at = now() - interval '25 hours' where id = (select id from ids where name = 'p1');
set local role authenticated;
select lives_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 400, 10, 'audio/webm', null) $$,
  'stale pending rows do not count');
select is(public.team_storage_limit('10000000-0000-0000-0000-000000000001'), 524288000::bigint, 'free limit 500 MB');
reset role;
update public.teams set plan = 'pro' where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 26214400, 10, 'audio/webm', null) $$,
  'pro team has no storage limit');
select is(public.team_storage_limit('10000000-0000-0000-0000-000000000001'), null::bigint, 'pro limit null');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.team_storage_limit('10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'not_member', 'limit not revealed to strangers');

-- ===== Comments =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$ insert into public.comments (section_id, recording_id, at_sec, body)
  values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 12, 'girişi kısalt') $$,
  'comment linked to a moment');
select ok(exists(select 1 from public.activity where verb = 'comment_added'), 'activity comment_added');
select throws_ok($$ insert into public.comments (section_id, at_sec, body) values ('30000000-0000-0000-0000-000000000001', 3, 'x') $$,
  '23514', null, 'at_sec needs a recording');
select throws_ok($$ insert into public.comments (section_id, recording_id, body)
  values ('30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 'x') $$,
  'P0001', 'recording_not_in_section', 'recording must belong to the section');
select throws_ok($$ insert into public.comments (section_id, body) values ('30000000-0000-0000-0000-000000000001', '   ') $$,
  '23514', null, 'blank comment rejected');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
delete from public.comments;
select is((select count(*)::int from public.comments), 1, 'member cannot delete others comment');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select is_empty($$ select 1 from public.comments $$, 'stranger sees no comments');

-- ===== Section delete protects others' recordings =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select throws_ok($$ delete from public.sections where id = '30000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'member cannot delete a section holding others recordings');

-- ===== Recording delete and storage cleanup queue =====
delete from public.recordings where id = '40000000-0000-0000-0000-000000000001';
select ok(exists(select 1 from public.recordings where id = '40000000-0000-0000-0000-000000000001'), 'member cannot delete others recording');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from public.recordings where id = (select id from ids where name = 'r1');
select ok(not exists(select 1 from public.recordings where id = (select id from ids where name = 'r1')), 'owner deletes a member recording');
select throws_ok($$ select * from public.storage_cleanup $$, '42501', null, 'cleanup queue hidden from users');
reset role;
select ok(exists(select 1 from public.storage_cleanup where path = (select path from ids where name = 'r1')),
  'deleted recording path queued for storage cleanup');

-- ===== Review fixes =====
-- Internal helpers are not callable by clients.
select ok(not has_function_privilege('authenticated', 'public.team_storage_used(uuid, uuid)', 'execute'), 'team_storage_used not callable');
select ok(not has_function_privilege('authenticated', 'public.team_storage_limit_internal(uuid)', 'execute'), 'team_storage_limit_internal not callable');

-- A client-chosen id makes begin idempotent (two tabs retrying one take create one recording).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select storage_path from public.begin_recording('30000000-0000-0000-0000-000000000001', 100, 1, 'audio/webm', null,
  '50000000-0000-0000-0000-000000000001')),
  '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/50000000-0000-0000-0000-000000000001.webm',
  'begin uses the client id');
select is((select storage_path from public.begin_recording('30000000-0000-0000-0000-000000000001', 100, 1, 'audio/webm', null,
  '50000000-0000-0000-0000-000000000001')),
  '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/50000000-0000-0000-0000-000000000001.webm',
  'repeating begin returns the same recording');
reset role;
select is((select count(*)::int from public.recordings where id = '50000000-0000-0000-0000-000000000001'), 1, 'only one row');
update public.recordings set created_at = now() - interval '25 hours' where id = '50000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 100, 1, 'audio/webm', null,
  '50000000-0000-0000-0000-000000000001') $$, 'an expired pending upload can begin again');
reset role;
select ok((select created_at > now() - interval '1 minute' from public.recordings where id = '50000000-0000-0000-0000-000000000001'),
  'expired reservation renewed');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 100, 1, 'audio/webm', null,
  '50000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_author', 'another user cannot reuse a recording id');
reset role;

select * from finish();
rollback;
