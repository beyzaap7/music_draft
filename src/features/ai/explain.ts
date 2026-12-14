import type { SongDetail } from '@/features/songs/queries';
import type { AiProvider } from '@/lib/ai/provider';
import { buildPrompt, parseAiReply, type AiReply } from '@/lib/ai/prompt';
import { analyzeSong, sectionSuggestions, suggestionContrast, tokenViews, toSectionInput } from '@/lib/theory/analyze';
import { keyLabel } from '@/lib/theory/keys';
import type { SuggestionKind } from '@/lib/theory/suggest';

export type ExplainInput = {
  teamId: string;
  songId: string;
  sectionId: string;
  compareId: string | null;
  kind: SuggestionKind;
  /** The suggestion's chord text as the member sees it; a different stored one → stale. */
  chordsText: string;
  style: string | null;
};

export type ExplainResult =
  | { ok: true; reply: AiReply; used: number; limit: number }
  | { ok: false; error: 'off' | 'limit' | 'stale' | 'failed' | 'forbidden' };

export type ExplainDeps = {
  loadSong(teamId: string, songId: string): Promise<SongDetail | null>;
  reserve(teamId: string): Promise<string>;
  finish(id: string, ok: boolean): Promise<void>;
  usage(teamId: string): Promise<{ used: number; limit: number }>;
  provider: AiProvider | null;
  timeoutMs: number;
};

/**
 * Explains one theory-engine suggestion with the AI model. The suggestion is recomputed from the
 * stored section (the client sends only ids), and a call is counted only when the reply is usable.
 */
export async function runExplain(deps: ExplainDeps, input: ExplainInput): Promise<ExplainResult> {
  if (!deps.provider) return { ok: false, error: 'off' };
  const detail = await deps.loadSong(input.teamId, input.songId);
  const section = detail?.sections.find((s) => s.id === input.sectionId);
  if (!detail || !section) return { ok: false, error: 'forbidden' };

  const inputs = detail.sections.map(toSectionInput);
  const analysis = analyzeSong(detail.song.key, inputs);
  const found = sectionSuggestions(inputs, analysis.key, input.sectionId, input.compareId)!;
  const suggestion = found.suggestions.find((s) => s.kind === input.kind);
  if (!suggestion || suggestion.chordsText !== input.chordsText) return { ok: false, error: 'stale' };

  let rowId: string;
  try {
    rowId = await deps.reserve(input.teamId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg.includes('ai_limit_reached')) return { ok: false, error: 'limit' };
    if (msg.includes('not_member')) return { ok: false, error: 'forbidden' };
    return { ok: false, error: 'failed' };
  }

  const prompt = buildPrompt({
    keyLabel: analysis.key ? keyLabel(analysis.key) : null,
    sectionName: found.target.name,
    current: section.chords,
    suggestion: suggestion.chordsText,
    kind: suggestion.kind,
    fits: tokenViews(suggestion.chordsText, analysis.key)
      .filter((t) => t.fit !== null)
      .map((t) => ({ raw: t.raw, fit: t.fit!, roman: t.roman })),
    contrast: suggestionContrast(found.target, found.compare, suggestion.chordsText),
    lyric: section.lyrics.find((l) => l.is_selected)?.body ?? null,
    style: input.style,
  });

  let reply: AiReply | null = null;
  try {
    reply = parseAiReply(await deps.provider.complete(prompt, AbortSignal.timeout(deps.timeoutMs)));
  } catch {
    reply = null;
  }
  await deps.finish(rowId, reply !== null);
  if (!reply) return { ok: false, error: 'failed' };
  const { used, limit } = await deps.usage(input.teamId);
  return { ok: true, reply, used, limit };
}

/** Trimmed style word, at most 60 characters; anything else → null. */
export function cleanStyle(style: unknown): string | null {
  if (typeof style !== 'string') return null;
  const s = style.trim();
  return s && s.length <= 60 ? s : null;
}
