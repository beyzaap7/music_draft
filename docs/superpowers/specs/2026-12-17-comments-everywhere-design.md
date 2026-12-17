# Comments on everything: design

Approved by the user on 2026-12-17.

## Intent
Every team member can comment on anything a teammate added, so feedback ("the second line is too long") stays next to the thing it is about instead of getting lost in chat apps. The why is our reading; the user did not correct it.

## Today
Each section has one shared thread that any member can write to. A comment can point at a moment of a section recording. Lyric ideas, whole-song recordings and the song itself cannot be commented on.

## Goals
- Every lyric idea, section recording and whole-song recording gets a comment button with a count. It opens the comments and a text field.
- The song itself gets a thread.
- The section thread stays, for chords and general talk. No existing comment is lost; those tied to a recording are shown under that recording.
- Recording comments, whole-song ones included, can be linked to the current second.
- The author's name is shown, other members see comments live, and they appear in the activity feed.
- Any member can delete any comment. Deleting a lyric idea or recording deletes its comments.

## Non-goals
Replies, editing comments, notifications, a separate pinned "note" type (comment and note are the same thing).

## Approaches
1. **Extend the `comments` table with optional targets (picked).** Reuses its access rules, live updates and activity; old rows stay valid.
2. One comment table per target: repeats rules, live updates and UI for each.
3. Generic `target_type` + `target_id`: no foreign keys, so cascading deletes need triggers.

The user approved the behaviour; the storage approach is the builder's call.
