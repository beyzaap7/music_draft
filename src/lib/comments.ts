/** What a comment is about. */
export type CommentTarget = { songId: string } | { sectionId: string } | { lyricIdeaId: string } | { recordingId: string };

export type CommentView = {
  id: string;
  author_id: string | null;
  body: string;
  /** Moment of the recording it is about, if any. */
  at_sec: number | null;
  created_at: string;
};

export type CommentRow = CommentView & { section_id: string | null; lyric_idea_id: string | null; recording_id: string | null };

export type GroupedComments = {
  song: CommentView[];
  sections: Map<string, CommentView[]>;
  lyrics: Map<string, CommentView[]>;
  recordings: Map<string, CommentView[]>;
};

/** Files a song's comments under their most specific target, oldest first. */
export function groupComments(rows: CommentRow[]): GroupedComments {
  const groups: GroupedComments = { song: [], sections: new Map(), lyrics: new Map(), recordings: new Map() };
  const push = (map: Map<string, CommentView[]>, key: string, c: CommentView) => {
    const list = map.get(key);
    if (list) list.push(c);
    else map.set(key, [c]);
  };
  for (const { section_id, lyric_idea_id, recording_id, ...c } of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const view = { ...c, at_sec: c.at_sec === null ? null : Number(c.at_sec) };
    if (recording_id) push(groups.recordings, recording_id, view);
    else if (lyric_idea_id) push(groups.lyrics, lyric_idea_id, view);
    else if (section_id) push(groups.sections, section_id, view);
    else groups.song.push(view);
  }
  return groups;
}
