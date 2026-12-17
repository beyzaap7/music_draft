-- pgTAP tests: comments on songs, sections, lyric ideas and recordings.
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
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Song', '00000000-0000-0000-0000-0000000000a1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Other', '00000000-0000-0000-0000-0000000000a1');
insert into public.sections (id, song_id, kind, created_by) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'verse', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'chorus', '00000000-0000-0000-0000-0000000000a1');
insert into public.lyric_ideas (id, section_id, body, author_id) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'owner lyric', '00000000-0000-0000-0000-0000000000a1');
insert into public.recordings (id, section_id, team_id, song_id, author_id, storage_path, mime, size_bytes, duration_sec, status) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'seed/verse.mp3', 'audio/mpeg', 100, 5, 'ready'),
  ('40000000-0000-0000-0000-000000000002', null, '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'seed/song.mp3', 'audio/mpeg', 100, 5, 'ready');

set local role authenticated;

-- ===== A member comments on the owner's content =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into public.comments (song_id, body) values ('20000000-0000-0000-0000-000000000001', 'on song') $$, 'song');
select is((select target from public.activity where verb = 'comment_added'), '{"song_title": "Song"}'::jsonb, 'song comment activity names only the song');
select lives_ok($$ insert into public.comments (section_id, body) values ('30000000-0000-0000-0000-000000000001', 'on section') $$, 'section');
select lives_ok($$ insert into public.comments (lyric_idea_id, body) values ('50000000-0000-0000-0000-000000000001', 'on lyric') $$, 'lyric idea');
select lives_ok($$ insert into public.comments (recording_id, at_sec, body) values ('40000000-0000-0000-0000-000000000001', 2, 'on take') $$, 'section recording');
select lives_ok($$ insert into public.comments (recording_id, at_sec, body) values ('40000000-0000-0000-0000-000000000002', 3, 'on full take') $$, 'whole-song recording');
select is((select count(*)::int from public.comments where song_id = '20000000-0000-0000-0000-000000000001'
  and team_id = '10000000-0000-0000-0000-000000000001' and author_id = '00000000-0000-0000-0000-0000000000a2'), 5, 'song, team and author are derived');
select is((select string_agg(body, ',' order by body) from public.comments where section_id = '30000000-0000-0000-0000-000000000001'),
  'on lyric,on section,on take', 'section is derived from the target');

-- ===== Invalid targets =====
select throws_ok($$ insert into public.comments (body) values ('x') $$, 'P0001', 'comment_target_missing', 'a target is required');
select throws_ok($$ insert into public.comments (lyric_idea_id, body) values ('50000000-0000-0000-0000-000000000009', 'x') $$,
  'P0001', 'comment_target_missing', 'unknown lyric idea');
select throws_ok($$ insert into public.comments (lyric_idea_id, section_id, body)
  values ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'x') $$, 'P0001', 'comment_target_mismatch', 'lyric idea of another section');
select throws_ok($$ insert into public.comments (recording_id, section_id, body)
  values ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'x') $$, 'P0001', 'recording_not_in_section', 'whole-song recording with a section');
select throws_ok($$ insert into public.comments (section_id, song_id, body)
  values ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'x') $$, 'P0001', 'comment_target_mismatch', 'section of another song');
select throws_ok($$ insert into public.comments (lyric_idea_id, recording_id, body)
  values ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'x') $$, '23514', null, 'one target only');

-- ===== Strangers =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select throws_ok($$ insert into public.comments (song_id, body) values ('20000000-0000-0000-0000-000000000001', 'x') $$, '42501', null, 'stranger: song');
select throws_ok($$ insert into public.comments (lyric_idea_id, body) values ('50000000-0000-0000-0000-000000000001', 'x') $$, '42501', null, 'stranger: lyric idea');
select throws_ok($$ insert into public.comments (recording_id, body) values ('40000000-0000-0000-0000-000000000002', 'x') $$, '42501', null, 'stranger: recording');
select is_empty($$ select 1 from public.comments $$, 'stranger sees nothing');

-- ===== Deleting a target deletes its comments =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from public.lyric_ideas where id = '50000000-0000-0000-0000-000000000001';
delete from public.recordings where id = '40000000-0000-0000-0000-000000000002';
select is((select string_agg(body, ',' order by body) from public.comments), 'on section,on song,on take', 'comments go with their target');

select public.trash_song('20000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.comments (song_id, body) values ('20000000-0000-0000-0000-000000000001', 'x') $$, 'P0001', 'song_trashed', 'trashed song');

select * from finish();
rollback;
