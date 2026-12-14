'use client';

import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

/** Shown when the free song limit is reached. The contact link is hidden until an address is configured. */
export function LimitDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-w-md rounded-xl bg-background p-6 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <h2 id={titleId} className="font-heading text-lg font-semibold">
        {tr.limit.title}
      </h2>
      <p className="mt-3 text-sm">{tr.limit.body}</p>
      <p className="mt-2 text-sm text-muted-foreground">{tr.limit.pro}</p>
      <div className="mt-5 flex justify-end gap-2">
        {CONTACT && (
          <a
            href={`mailto:${CONTACT}`}
            className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {tr.limit.contact}
          </a>
        )}
        <Button type="button" className="h-11" onClick={onClose}>
          {tr.limit.close}
        </Button>
      </div>
    </dialog>
  );
}
