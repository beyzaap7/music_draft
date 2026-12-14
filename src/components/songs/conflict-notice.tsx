'use client';

import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

/** Someone else changed the field while this user was editing it: choose theirs or keep mine. */
export function ConflictNotice({ by, onTakeTheirs, onKeepMine }: { by: string | null; onTakeTheirs: () => void; onKeepMine: () => void }) {
  return (
    <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
      <span>{tr.conflict.changedBy(by || tr.conflict.someone)}</span>
      <Button type="button" variant="outline" size="sm" className="h-11" onClick={onTakeTheirs}>
        {tr.conflict.seeTheirs}
      </Button>
      <Button type="button" size="sm" className="h-11" onClick={onKeepMine}>
        {tr.conflict.keepMine}
      </Button>
    </div>
  );
}
