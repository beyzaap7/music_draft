'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { explainSuggestion } from '@/features/ai/actions';
import type { AiReply } from '@/lib/ai/prompt';
import type { SuggestionKind } from '@/lib/theory/suggest';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n/tr';

type Props = {
  teamId: string;
  songId: string;
  sectionId: string;
  compareId: string | null;
  kind: SuggestionKind;
  chordsText: string;
  style: string;
  onLimit: () => void;
  /** Button text. */
  label?: string;
  disabled?: boolean;
  /** Fields shown before the button; Enter in them submits. */
  children?: React.ReactNode;
};

/** AI explanation form for one suggestion; the reply is shown as plain text. */
export function AiExplain({ teamId, songId, sectionId, compareId, kind, chordsText, style, onLimit, label = tr.ai.explain, disabled, children }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ reply: AiReply; used: number; limit: number } | null>(null);

  function explain(e: React.FormEvent) {
    e.preventDefault();
    if (pending || disabled) return;
    startTransition(async () => {
      let res;
      try {
        res = await explainSuggestion({ teamId, songId, sectionId, compareId, kind, chordsText, style: style || null });
      } catch {
        toast(tr.ai.failed);
        return;
      }
      if (res.ok) {
        setResult({ reply: res.reply, used: res.used, limit: res.limit });
      } else if (res.error === 'limit') {
        onLimit();
      } else if (res.error === 'stale') {
        toast(tr.ai.stale);
        router.refresh();
      } else {
        toast(res.error === 'off' ? tr.ai.off : tr.ai.failed);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={explain} className="flex flex-col items-start gap-2">
        {children}
        <Button type="submit" variant="outline" className="h-11" disabled={pending || disabled}>
          <Sparkles aria-hidden className="size-4" />
          {pending ? tr.ai.loading : label}
        </Button>
      </form>
      <div aria-live="polite" className="flex flex-col gap-1 text-sm">
        {result && (
          <>
            <p className="whitespace-pre-line">{result.reply.explanation}</p>
            {result.reply.variations.length > 0 && (
              <>
                <p className="font-medium">{tr.ai.variations}</p>
                <ul className="list-disc pl-5">
                  {result.reply.variations.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="text-xs text-muted-foreground">{tr.ai.usage(result.used, result.limit)}</p>
          </>
        )}
      </div>
    </div>
  );
}
