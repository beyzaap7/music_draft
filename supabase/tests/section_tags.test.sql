-- pgTAP tests for section tags (melody range, rhythm density) through save_field.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- Fixtures (as postgres): owner b1, member b2, stranger b4; team with one song and one section.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tags-owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tags-member@example.com'),
  ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tags-stranger@example.com');
insert into public.teams (id, name, owner_id) values
  ('10000000-0000-0000-0000-0000000000b1', 'Tag Band', '00000000-0000-0000-0000-0000000000b1');
insert into public.team_members (team_id, user_id, role) values
  ('10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'member');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
insert into public.songs (team_id, title) values ('10000000-0000-0000-0000-0000000000b1', 'Tagged');
insert into public.sections (song_id, kind) select id, 'verse' from public.songs where title = 'Tagged';

select is(public.save_field('sections', (select id from public.sections limit 1), 'melody_range', null, 'wide') ->> 'status', 'saved', 'member sets melody range');
select is(public.save_field('sections', (select id from public.sections limit 1), 'rhythm_density', null, 'dense') ->> 'status', 'saved', 'member sets rhythm density');
select throws_ok($$ select public.save_field('sections', (select id from public.sections limit 1), 'melody_range', 'wide', 'huge') $$,
  '23514', null, 'invalid melody range rejected');
select is(public.save_field('sections', (select id from public.sections limit 1), 'melody_range', 'wide', null) ->> 'status', 'saved', 'melody range can be unset');
select is((select melody_range from public.sections limit 1), null, 'melody range is null again');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b4","role":"authenticated"}', true);
reset role;
select set_config('test.section_id', (select id::text from public.sections where song_id = (select id from public.songs where title = 'Tagged')), true);
set local role authenticated;
select is(public.save_field('sections', current_setting('test.section_id')::uuid, 'rhythm_density', 'dense', 'sparse') ->> 'status', 'missing', 'stranger cannot set tags');

select * from finish();
rollback;
