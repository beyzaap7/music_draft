'use client';

import { useId, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { CommentThread, type CommentThreadProps } from '@/components/comments/comment-thread';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

/** Button with the comment count that opens the thread. Place it last in a wrapping flex row: the thread takes the next full line. */
export function CommentToggle(props: CommentThreadProps) {
  const [open, setOpen] = useState(false);
  // Once opened the thread stays mounted, so closing it keeps a half-written comment.
  const [mounted, setMounted] = useState(false);
  const panelId = useId();

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-11"
        aria-expanded={open}
        aria-controls={mounted ? panelId : undefined}
        onClick={() => {
          setMounted(true);
          setOpen(!open);
        }}
      >
        <MessageCircle aria-hidden className="size-4" />
        {tr.comments.toggle(props.comments.length)}
      </Button>
      {mounted && (
        <div id={panelId} hidden={!open} className="basis-full border-t pt-3">
          <CommentThread {...props} />
        </div>
      )}
    </>
  );
}
