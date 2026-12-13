'use client';

import { useActionState } from 'react';
import { createTeam } from '@/features/teams/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from '@/lib/i18n/tr';

export function CreateTeamForm() {
  const [state, action, pending] = useActionState(createTeam, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">{tr.onboarding.teamNameLabel}</Label>
        <Input id="name" name="name" required maxLength={80} className="h-11" />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-11">
        {tr.onboarding.create}
      </Button>
    </form>
  );
}
