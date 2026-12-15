-- pgTAP tests: members delete team content, place_section, whole-song recordings.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Band', '00000000-0000-0000-0000-0000000000a1');
insert into public.team_members (team_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member');
insert into public.songs (id, team_id, title, created_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Song', '00000000-0000-0000-0000-0000000000a1');
insert into public.sections (id, song_id, kind, created_by) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'intro', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'verse', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'chorus', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', 'outro', '00000000-0000-0000-0000-0000000000a1');

set local role authenticated;

-- ===== place_section =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.place_section('30000000-0000-0000-0000-000000000001', 2) $$, 'P0001', 'not_member', 'stranger cannot place');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select public.place_section('30000000-0000-0000-0000-000000000004', 1);
select is((select string_agg(kind || position, ',' order by position) from public.sections), 'intro1,outro2,verse3,chorus4', 'moved up');
select public.place_section('30000000-0000-0000-0000-000000000001', 2);
select is((select string_agg(kind || position, ',' order by position) from public.sections), 'outro1,verse2,intro3,chorus4', 'moved down');
select public.place_section('30000000-0000-0000-0000-000000000004', 99);
select is((select string_agg(kind || position, ',' order by position) from public.sections), 'verse1,intro2,chorus3,outro4', 'index past the end is clamped');
select public.place_section('30000000-0000-0000-0000-000000000004', -5);
select is((select string_agg(kind || position, ',' order by position) from public.sections), 'outro1,verse2,intro3,chorus4', 'negative index is clamped');

-- ===== Whole-song recordings =====
select is((select count(*)::int from public.begin_recording(null, 100, 200, 'audio/mpeg', null,
  '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001')), 1, 'member begins a whole-song recording');
select is((select section_id from public.recordings where id = '40000000-0000-0000-0000-000000000001'), null, 'it has no section');
select throws_ok($$ select public.begin_recording('30000000-0000-0000-0000-000000000001', 100, 1, 'audio/mpeg', null,
  '40000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_author', 'its id cannot be reused for a section');
select throws_ok($$ select public.begin_recording(null, 100, 1, 'audio/mpeg', null) $$, '42501', 'not_member', 'section or song is required');
insert into storage.objects (bucket_id, name, metadata)
  select 'recordings', storage_path, '{"size": 90}' from public.recordings where id = '40000000-0000-0000-0000-000000000001';
select lives_ok($$ select public.finish_recording('40000000-0000-0000-0000-000000000001') $$, 'finishes without a section');
select is((select target from public.activity where verb = 'recording_added'), '{"song_title": "Song"}'::jsonb, 'activity names only the song');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ select public.begin_recording(null, 100, 1, 'audio/mpeg', null, null, '20000000-0000-0000-0000-000000000001') $$,
  '42501', 'not_member', 'stranger cannot begin a whole-song recording');

reset role;
insert into public.recordings (id, section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, status) values
  ('40000000-0000-0000-0000-000000000002', null, '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000000a1', 'seed/song.mp3', 'audio/mpeg', 100, 5, 'ready'),
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'seed/verse.mp3', 'audio/mpeg', 100, 5, 'ready');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select public.select_recording('40000000-0000-0000-0000-000000000003', true);
select public.select_recording('40000000-0000-0000-0000-000000000001', true);
select public.select_recording('40000000-0000-0000-0000-000000000002', true);
select is((select string_agg(right(id::text, 1), ',' order by id) from public.recordings where is_selected), '2,3',
  'one selected whole-song recording; section selections untouched');

-- ===== Members delete the owner's content; strangers do not =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into public.lyric_ideas (section_id, body) values ('30000000-0000-0000-0000-000000000002', 'owner lyric'), ('30000000-0000-0000-0000-000000000003', 'kept');
insert into public.comments (section_id, body) values ('30000000-0000-0000-0000-000000000002', 'owner comment');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
delete from public.recordings;
delete from public.comments;
delete from public.lyric_ideas;
delete from public.sections;
select throws_ok($$ select public.trash_song('20000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_member', 'stranger cannot trash');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select count(*)::int from public.recordings) + (select count(*)::int from public.comments)
  + (select count(*)::int from public.lyric_ideas) + (select count(*)::int from public.sections), 10, 'stranger deleted nothing');
delete from public.recordings where id = '40000000-0000-0000-0000-000000000002';
delete from public.comments where body = 'owner comment';
delete from public.lyric_ideas where body = 'owner lyric';
select is((select count(*)::int from public.recordings where id = '40000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.comments) + (select count(*)::int from public.lyric_ideas where body = 'owner lyric'), 0,
  'member deletes the owner''s recording, comment and lyric');
select lives_ok($$ delete from public.sections where id = '30000000-0000-0000-0000-000000000003' $$, 'member deletes a section holding others'' lyrics');
select is((select count(*)::int from public.sections), 3, 'section is gone');
select lives_ok($$ select public.trash_song('20000000-0000-0000-0000-000000000001') $$, 'member trashes a song');
select ok((select deleted_at is not null from public.songs), 'song is in the trash');
select lives_ok($$ select public.restore_song('20000000-0000-0000-0000-000000000001') $$, 'member restores a song');

select * from finish();
rollback;
