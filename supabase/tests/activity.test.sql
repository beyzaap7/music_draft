-- pgTAP tests for the activity log, realtime publication and trash purge.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm@example.com'),
  ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's@example.com');
insert into public.teams (id, name, owner_id) values
  ('20000000-0000-0000-0000-000000000001', 'Band', '00000000-0000-0000-0000-0000000000b1');
insert into public.team_members (team_id, user_id, role) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'member');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
insert into public.songs (team_id, title) values ('20000000-0000-0000-0000-000000000001', 'Gece Treni');
select is(
  (select jsonb_build_object('verb', verb, 'actor', actor_id, 'target', target) from public.activity),
  jsonb_build_object('verb', 'song_created', 'actor', '00000000-0000-0000-0000-0000000000b2', 'target', jsonb_build_object('song_title', 'Gece Treni')),
  'song_created logged with actor and title');
select is((select song_id from public.activity), (select id from public.songs), 'activity carries song_id');

insert into public.sections (song_id, kind, label) select id, 'verse', 'Verse 2' from public.songs;
select is(
  (select target - 'section_id' from public.activity where verb = 'section_added'),
  '{"song_title":"Gece Treni","kind":"verse","label":"Verse 2"}'::jsonb,
  'section_added target');
select is((select (target ->> 'section_id')::uuid from public.activity where verb = 'section_added'),
  (select id from public.sections), 'section_added carries section_id');

insert into public.lyric_ideas (section_id, body) select id, 'ilk söz' from public.sections;
select is((select count(*)::int from public.activity where verb = 'lyric_added' and target ->> 'label' = 'Verse 2'), 1, 'lyric_added logged');
select public.select_lyric((select id from public.lyric_ideas), true);
select is((select count(*)::int from public.activity where verb = 'lyric_selected'), 1, 'lyric_selected logged');

update public.sections set chords = 'Am F';
update public.sections set chords = 'Am F C';
select is((select count(*)::int from public.activity where verb = 'chords_updated'), 1, 'chords updates by same user coalesce');
update public.sections set label = 'V2';
select is((select count(*)::int from public.activity where verb = 'chords_updated'), 1, 'non-chord edit is not logged as chords_updated');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
update public.sections set chords = 'Am F C G';
select is((select count(*)::int from public.activity where verb = 'chords_updated'), 2, 'another user''s chord edit is logged');

select public.trash_song((select id from public.songs));
select public.restore_song((select id from public.songs));
select is((select string_agg(verb, ',' order by id) from public.activity where verb like 'song_%'),
  'song_created,song_trashed,song_restored', 'trash and restore logged');

select throws_ok($$ insert into public.activity (team_id, verb, target) values ('20000000-0000-0000-0000-000000000001', 'song_created', '{}') $$,
  '42501', null, 'client cannot insert activity');
select throws_ok($$ update public.activity set verb = 'x' $$, '42501', null, 'client cannot update activity');
select throws_ok($$ delete from public.activity $$, '42501', null, 'client cannot delete activity');
select throws_ok($$ select public.purge_trash() $$, '42501', null, 'client cannot run purge');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b4","role":"authenticated"}', true);
select is_empty($$ select * from public.activity $$, 'stranger sees no activity');

-- ===== Purge, cron, publication (as postgres) =====
reset role;
update public.teams set plan = 'pro';
insert into public.songs (team_id, title, created_by, deleted_at) values
  ('20000000-0000-0000-0000-000000000001', 'Gone', '00000000-0000-0000-0000-0000000000b1', now() - interval '31 days'),
  ('20000000-0000-0000-0000-000000000001', 'Kept', '00000000-0000-0000-0000-0000000000b1', now() - interval '29 days');
select public.purge_trash();
select is((select string_agg(title, ',' order by title) from public.songs where deleted_at is not null and team_id = '20000000-0000-0000-0000-000000000001'), 'Kept', 'purge removes only songs trashed over 30 days');
select ok(exists (select 1 from cron.job where jobname = 'purge-trash'), 'purge-trash cron job scheduled');
select is(
  (select string_agg(tablename, ',' order by tablename) from pg_publication_tables
   where pubname = 'supabase_realtime' and schemaname = 'public'),
  'activity,comments,lyric_ideas,recordings,sections,songs', 'realtime publication tables');

select * from finish();
rollback;
