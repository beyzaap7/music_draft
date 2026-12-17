import { describe, expect, it } from 'vitest';
import { groupComments, type CommentRow } from '@/lib/comments';

const row = (id: string, created_at: string, target: Partial<CommentRow> = {}): CommentRow => ({
  id, created_at, author_id: 'u1', body: id, at_sec: null, section_id: null, lyric_idea_id: null, recording_id: null, ...target,
});

describe('groupComments', () => {
  it('files each comment under its most specific target only', () => {
    const g = groupComments([
      row('song', '1'),
      row('section', '2', { section_id: 's1' }),
      row('lyric', '3', { section_id: 's1', lyric_idea_id: 'l1' }),
      row('take', '4', { section_id: 's1', recording_id: 'r1' }),
      row('fullTake', '5', { recording_id: 'r2' }),
    ]);
    expect(g.song.map((c) => c.id)).toEqual(['song']);
    expect(g.sections.get('s1')?.map((c) => c.id)).toEqual(['section']);
    expect(g.lyrics.get('l1')?.map((c) => c.id)).toEqual(['lyric']);
    expect(g.recordings.get('r1')?.map((c) => c.id)).toEqual(['take']);
    expect(g.recordings.get('r2')?.map((c) => c.id)).toEqual(['fullTake']);
  });

  it('orders oldest first', () => {
    expect(groupComments([row('b', '2026-01-02'), row('a', '2026-01-01')]).song.map((c) => c.id)).toEqual(['a', 'b']);
  });
});
