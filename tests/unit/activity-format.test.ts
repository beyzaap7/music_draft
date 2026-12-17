import { formatActivity, relativeTime } from '@/lib/activity-format';

const target = { song_title: 'Gece Treni', kind: 'verse', label: 'Verse 2', section_id: 'x' };

test('lyric_added names the actor, song and section label', () => {
  expect(formatActivity({ verb: 'lyric_added', target }, 'Deniz')).toBe('Deniz, Gece Treni · Verse 2 bölümüne söz ekledi');
});

test('a section without label falls back to its kind name', () => {
  expect(formatActivity({ verb: 'chords_updated', target: { ...target, kind: 'chorus', label: null } }, 'Ece')).toBe(
    'Ece, Gece Treni · Nakarat akorlarını değiştirdi',
  );
});

test('song verbs', () => {
  expect(formatActivity({ verb: 'song_created', target: { song_title: 'Gece Treni' } }, 'Deniz')).toBe('Deniz, Gece Treni şarkısını ekledi');
  expect(formatActivity({ verb: 'song_trashed', target: { song_title: 'Gece Treni' } }, 'Deniz')).toBe('Deniz, Gece Treni şarkısını çöpe taşıdı');
});

test('unknown verb still produces a sentence', () => {
  expect(formatActivity({ verb: 'mystery', target: {} }, 'Deniz')).toBe('Deniz bir değişiklik yaptı');
});

test('relative time in Turkish', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  expect(relativeTime('2026-12-13T11:58:00Z', now)).toBe('2 dakika önce');
  expect(relativeTime('2026-12-13T11:59:50Z', now)).toBe('az önce');
  expect(relativeTime('2026-12-13T09:00:00Z', now)).toBe('3 saat önce');
  expect(relativeTime('2026-12-11T12:00:00Z', now)).toBe('2 gün önce');
});

test('recording and comment verbs', () => {
  expect(formatActivity({ verb: 'recording_added', target }, 'Deniz')).toBe('Deniz, Gece Treni · Verse 2 bölümüne kayıt ekledi');
  expect(formatActivity({ verb: 'recording_selected', target }, 'Deniz')).toBe('Deniz, Gece Treni · Verse 2 için bir kayıt seçti');
  expect(formatActivity({ verb: 'comment_added', target }, 'Deniz')).toBe('Deniz, Gece Treni · Verse 2 bölümüne yorum yazdı');
});

test('whole-song recordings name only the song', () => {
  const songOnly = { song_title: 'Gece Treni' };
  expect(formatActivity({ verb: 'recording_added', target: songOnly }, 'Deniz')).toBe('Deniz, Gece Treni için tam şarkı kaydı ekledi');
  expect(formatActivity({ verb: 'recording_selected', target: songOnly }, 'Deniz')).toBe('Deniz, Gece Treni için bir tam şarkı kaydı seçti');
});

test('a comment on the song itself names only the song', () => {
  expect(formatActivity({ verb: 'comment_added', target: { song_title: 'Gece Treni' } }, 'Deniz')).toBe('Deniz, Gece Treni şarkısına yorum yazdı');
});
