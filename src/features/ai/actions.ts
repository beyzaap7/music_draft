'use server';

import { getSong } from '@/features/songs/queries';
import { cleanStyle, runExplain, type ExplainInput, type ExplainResult } from '@/features/ai/explain';
import { getProvider } from '@/lib/ai/provider';
import { createServerClient } from '@/lib/supabase/server';

const KINDS = ['startElsewhere', 'parallelColor', 'fasterChange'];

/** Explains one harmony-assistant suggestion with the AI model; counts only successful answers. */
export async function explainSuggestion(input: ExplainInput): Promise<ExplainResult> {
  if (!KINDS.includes(input.kind)) return { ok: false, error: 'stale' };
  const supabase = await createServerClient();
  return runExplain(
    {
      loadSong: getSong,
      async reserve(teamId) {
        const { data, error } = await supabase.rpc('reserve_ai_call', { p_team: teamId });
        if (error || !data) throw new Error(error?.message ?? 'reserve_failed');
        return data;
      },
      async finish(id, ok) {
        await supabase.rpc('finish_ai_call', { p_id: id, p_ok: ok });
      },
      async usage(teamId) {
        const { data } = await supabase.rpc('team_usage', { p_team: teamId });
        const ai = (data as { ai?: { used: number; limit: number } } | null)?.ai;
        return { used: Number(ai?.used ?? 0), limit: Number(ai?.limit ?? 0) };
      },
      provider: getProvider(),
      timeoutMs: 15_000,
    },
    { ...input, compareId: input.compareId || null, style: cleanStyle(input.style) },
  );
}
