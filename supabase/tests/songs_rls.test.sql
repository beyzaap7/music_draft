-- pgTAP tests for songs, sections, lyric ideas: permissions, song limit, trash.
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

-- Fixtures (as postgres): owner a1, members a2 + a3, stranger a4; free team T.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member2@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000001', 'Band', '00000000-0000-0000-0000-0000000000a1');
insert into public.team_members (team_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member');

-- ===== Member creates songs =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S1') $$, 'member creates song');
select is((select created_by from public.songs where title = 'S1'), '00000000-0000-0000-0000-0000000000a2'::uuid, 'created_by set to caller');
select is((select status from public.songs where title = 'S1'), 'idea', 'status defaults to idea');
select throws_ok($$ insert into public.songs (team_id, title, status) values ('10000000-0000-0000-0000-000000000001', 'Sx', 'ready') $$,
  '42501', null, 'client cannot set non-granted song columns on insert');

-- ===== Stranger =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
select is_empty($$ select * from public.songs $$, 'stranger sees no songs');
select throws_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'X') $$,
  '42501', null, 'stranger cannot create song');

-- ===== Song limit and trash permissions =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S2') $$, 'second song');
select lives_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S3') $$, 'third song');
select throws_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S4') $$,
  'P0001', 'song_limit_reached', 'fourth song rejected on free plan');
select throws_ok($$ select public.trash_song((select id from public.songs where title = 'S1')) $$,
  'P0001', 'not_owner', 'member cannot trash song');
select throws_ok($$ update public.songs set deleted_at = now() where title = 'S1' $$, '42501', null, 'member cannot write deleted_at');
select lives_ok($$ update public.songs set title = 'S1 new', key = 'Am', bpm = 92, status = 'demo' where title = 'S1' $$, 'member edits song fields');
select is((select updated_by from public.songs where title = 'S1 new'), '00000000-0000-0000-0000-0000000000a2'::uuid, 'updated_by set on edit');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(public.team_song_limit('10000000-0000-0000-0000-000000000001'), 3, 'free limit is 3');
select lives_ok($$ select public.trash_song((select id from public.songs where title = 'S1 new')) $$, 'owner trashes song');
select lives_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S4') $$, 'trashed song frees a slot');
select throws_ok($$ select public.restore_song((select id from public.songs where title = 'S1 new')) $$,
  'P0001', 'song_limit_reached', 'restore blocked when limit is full');

reset role;
update public.teams set plan = 'pro' where id = '10000000-0000-0000-0000-000000000001';
insert into public.songs (team_id, title, created_by, deleted_at)
  values ('10000000-0000-0000-0000-000000000001', 'Old', '00000000-0000-0000-0000-0000000000a1', now() - interval '31 days');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(public.team_song_limit('10000000-0000-0000-0000-000000000001'), null, 'pro has no song limit');
select lives_ok($$ insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-000000000001', 'S5') $$, 'pro team exceeds 3 songs');
select lives_ok($$ select public.restore_song((select id from public.songs where title = 'S1 new')) $$, 'owner restores song');
select is((select deleted_at from public.songs where title = 'S1 new'), null, 'restore clears deleted_at');
select throws_ok($$ select public.restore_song((select id from public.songs where title = 'Old')) $$,
  'P0001', 'trash_expired', 'cannot restore after 30 days');

-- ===== Sections =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into public.sections (song_id, kind) select id, 'verse' from public.songs where title = 'S2' $$, 'member adds verse');
select lives_ok($$ insert into public.sections (song_id, kind, label) select id, 'chorus', 'Nakarat' from public.songs where title = 'S2' $$, 'member adds chorus');
select is((select team_id from public.sections where kind = 'verse'), '10000000-0000-0000-0000-000000000001'::uuid, 'section team_id copied from song');
select is((select position from public.sections where kind = 'chorus'), 2, 'new section appended');
select throws_ok($$ insert into public.sections (song_id, kind) select id, 'verse' from public.songs where title = 'Old' $$,
  'P0001', 'song_trashed', 'cannot add section to trashed song');
select lives_ok($$ select public.move_section((select id from public.sections where kind = 'chorus'), -1) $$, 'move chorus up');
select is((select string_agg(kind, ',' order by position) from public.sections), 'chorus,verse', 'sections swapped');
select lives_ok($$ select public.move_section((select id from public.sections where kind = 'chorus'), -1) $$, 'move at top is a no-op');
select is((select string_agg(kind || position, ',' order by position) from public.sections), 'chorus1,verse2', 'order unchanged at edge');
select lives_ok($$ update public.sections set chords = 'Am F C G' where kind = 'verse' $$, 'member edits chords');
select throws_ok($$ update public.sections set team_id = '10000000-0000-0000-0000-000000000001' $$, '42501', null, 'member cannot write section team_id');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
select lives_ok($$ insert into public.sections (song_id, kind) select id, 'bridge' from public.songs where title = 'S2' $$, 'member2 adds bridge');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
delete from public.sections where kind = 'bridge';
select is((select count(*)::int from public.sections where kind = 'bridge'), 1, 'member cannot delete another member''s section');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
delete from public.sections where kind = 'bridge';
select is((select count(*)::int from public.sections where kind = 'bridge'), 0, 'creator deletes own section');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from public.sections where kind = 'chorus';
select is((select count(*)::int from public.sections where kind = 'chorus'), 0, 'owner deletes any section');

-- ===== Lyric ideas =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select lives_ok($$ insert into public.lyric_ideas (section_id, body) select id, 'L1' from public.sections where kind = 'verse' $$, 'member adds lyric idea');
select is((select author_id from public.lyric_ideas where body = 'L1'), '00000000-0000-0000-0000-0000000000a2'::uuid, 'author_id set to caller');
select throws_ok($$ insert into public.lyric_ideas (section_id, body) select id, '   ' from public.sections where kind = 'verse' $$,
  '23514', null, 'blank lyric rejected');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
insert into public.lyric_ideas (section_id, body) select id, 'L2' from public.sections where kind = 'verse';
update public.lyric_ideas set body = 'hacked' where body = 'L1';
select is((select count(*)::int from public.lyric_ideas where body = 'L1'), 1, 'non-author cannot edit lyric');
select throws_ok($$ update public.lyric_ideas set is_selected = true $$, '42501', null, 'client cannot write is_selected');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
update public.lyric_ideas set body = 'L1b' where body = 'L1';
select is((select count(*)::int from public.lyric_ideas where body = 'L1b'), 1, 'author edits own lyric');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
select public.select_lyric((select id from public.lyric_ideas where body = 'L1b'), true);
select public.select_lyric((select id from public.lyric_ideas where body = 'L2'), true);
select is((select string_agg(body, ',') from public.lyric_ideas where is_selected), 'L2', 'selecting one unselects the other');
select public.select_lyric((select id from public.lyric_ideas where body = 'L2'), false);
select is((select count(*)::int from public.lyric_ideas where is_selected), 0, 'unselect leaves none selected');
delete from public.lyric_ideas where body = 'L1b';
select is((select count(*)::int from public.lyric_ideas where body = 'L1b'), 1, 'member cannot delete another''s lyric');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from public.lyric_ideas where body = 'L1b';
select is((select count(*)::int from public.lyric_ideas where body = 'L1b'), 0, 'owner deletes any lyric');

-- ===== Section with someone else's lyric cannot be deleted by a non-owner =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
insert into public.sections (song_id, kind) select id, 'outro' from public.songs where title = 'S2';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into public.lyric_ideas (section_id, body) select id, 'kept' from public.sections where kind = 'outro';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
select throws_ok($$ delete from public.sections where kind = 'outro' $$, 'P0001', 'section_has_others_lyrics', 'creator cannot delete a section holding others'' lyrics');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$ delete from public.sections where kind = 'outro' $$, 'owner can delete it');

-- ===== save_field compare-and-set =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is(public.save_field('songs', (select id from public.songs where title = 'S2'), 'bpm', null, '100') ->> 'status', 'saved', 'save_field saves when expected matches');
select is(public.save_field('songs', (select id from public.songs where title = 'S2'), 'bpm', null, '90'),
  jsonb_build_object('status', 'conflict', 'current', '100', 'updated_by', '00000000-0000-0000-0000-0000000000a2'), 'save_field reports conflict with current value');
select is(public.save_field('songs', gen_random_uuid(), 'title', 'a', 'b') ->> 'status', 'missing', 'save_field reports missing row');
select throws_ok($$ select public.save_field('songs', gen_random_uuid(), 'deleted_at', null, 'now') $$, 'P0001', 'field_not_editable', 'save_field rejects other fields');
select is(public.save_field('lyric_ideas', (select id from public.lyric_ideas where body = 'L2'), 'body', 'L2', 'x') ->> 'status', 'conflict', 'save_field obeys RLS (non-author)');

select * from finish();
rollback;
