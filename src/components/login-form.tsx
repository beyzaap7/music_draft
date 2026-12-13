'use client';

import { useActionState } from 'react';
import { sendMagicLink, type MagicLinkState } from '@/features/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from '@/lib/i18n/tr';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<MagicLinkState, FormData>(sendMagicLink, {});

  if (state.sent) {
    return (
      <p role="status" className="text-sm text-foreground">
        {tr.auth.linkSent}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next ?? ''} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{tr.auth.emailLabel}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required className="h-11" />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-11">
        {tr.auth.sendLink}
      </Button>
    </form>
  );
}
