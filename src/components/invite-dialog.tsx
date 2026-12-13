'use client';

import { useId, useState, useTransition } from 'react';
import { UserPlus } from 'lucide-react';
import { createInvite } from '@/features/teams/invite-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from '@/lib/i18n/tr';

/** Owner-only inline panel to invite someone by email. */
export function InviteDialog({ teamId }: { teamId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const inputId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createInvite(teamId, email);
      if (res.error) {
        setMessage({ kind: 'error', text: res.error });
        return;
      }
      setMessage({ kind: 'ok', text: tr.invite.sent });
      setEmail('');
      setOpen(false);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMessage(null);
          }}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
        >
          <UserPlus aria-hidden className="size-4" />
          {tr.invite.inviteByEmail}
        </button>
      )}
      {open && (
        <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg bg-sidebar-accent p-3">
          <Label htmlFor={inputId} className="text-sidebar-foreground">
            {tr.auth.emailLabel}
          </Label>
          <Input
            id={inputId}
            type="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 bg-background text-foreground"
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending} className="h-11 flex-1">
              {tr.invite.send}
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>
              {tr.invite.cancel}
            </Button>
          </div>
        </form>
      )}
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className="px-3 text-sm text-sidebar-foreground">
          {message.text}
        </p>
      )}
    </div>
  );
}
