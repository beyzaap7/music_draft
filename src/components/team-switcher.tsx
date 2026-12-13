'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { switchTeam } from '@/features/teams/actions';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tr } from '@/lib/i18n/tr';

type Props = { currentId: string; teams: { id: string; name: string }[] };

export function TeamSwitcher({ currentId, teams }: Props) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={tr.team.switchTeam}
          disabled={pending}
          className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
        >
          {tr.team.switchTeam}
          <ChevronsUpDown aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {teams.map((t) => (
            <DropdownMenuItem
              key={t.id}
              className="min-h-11"
              onClick={() => startTransition(() => switchTeam(t.id))}
            >
              <span className="flex-1">{t.name}</span>
              {t.id === currentId && <Check aria-hidden className="size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Link
        href="/onboarding"
        className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 outline-none"
      >
        <Plus aria-hidden className="size-4" />
        {tr.team.newTeam}
      </Link>
    </div>
  );
}
