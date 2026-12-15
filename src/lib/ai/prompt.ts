import type { SuggestionKind } from '@/lib/theory/suggest';

/** Theory-engine output for one suggestion, the only facts the model gets. */
export type ExplainContext = {
  keyLabel: string | null;
  sectionName: string;
  current: string;
  suggestion: string;
  kind: SuggestionKind;
  fits: { raw: string; fit: string; roman: string | null }[];
  contrast: number | null;
  lyric: string | null;
  style: string | null;
};

export type AiReply = { explanation: string; variations: string[] };

const LYRIC_MAX = 600;
const STYLE_MAX = 60;
const EXPLANATION_MAX = 800;
const VARIATION_MAX = 200;
const VARIATIONS = 2;

const KIND_TEXT: Record<SuggestionKind, string> = {
  startElsewhere: 'bölüme farklı bir akordan girmek',
  parallelColor: 'paralel majör/minör rengi',
  fasterChange: 'aynı akorlarla daha hızlı değişim',
};

const SYSTEM = [
  'Bir grubun şarkı yazmasına yardım eden bir müzik asistanısın.',
  'Sana bir kural tabanlı teori motorunun sonucunu veriyoruz; hesap yapma, yalnızca bu sonucu açıkla.',
  'Yeni akor sembolü önerme ve verilen akorları değiştirme; teori motorunun söylediğiyle çelişme.',
  'Türkçe, sade ve kısa yaz (en fazla 4 cümle). Müzisyenlere hitap et, terimleri kısaca açıkla.',
  'Ayrıca söze ve istenen tarza göre en fazla 2 kısa varyasyon fikri ver (çalış, dinamik, ritim, enstrümantasyon gibi; akor değil).',
  'İstenen tarz verildiyse açıklamada önerinin o tarza nasıl uyduğunu söyle ve varyasyonları o tarza özgü seç.',
  'Yalnızca şu JSON biçiminde yanıt ver: {"explanation": "...", "variations": ["...", "..."]}',
].join('\n');

/** Builds the system and user messages from the engine output. */
export function buildPrompt(ctx: ExplainContext): { system: string; user: string } {
  const lines = [
    `Bölüm: ${ctx.sectionName}`,
    ctx.keyLabel ? `Şarkının tonu: ${ctx.keyLabel}` : 'Şarkının tonu: belirtilmemiş',
    `Şu anki akorlar: ${ctx.current}`,
    `Öneri (${KIND_TEXT[ctx.kind]}): ${ctx.suggestion}`,
  ];
  if (ctx.fits.length) {
    lines.push(
      'Önerideki akorların tona uyumu: ' +
        ctx.fits.map((f) => `${f.raw} = ${f.fit}${f.roman ? ` (${f.roman})` : ''}`).join(', '),
    );
  }
  if (ctx.contrast !== null) lines.push(`Karşılaştırılan bölümle kontrast skoru (0-100): ${ctx.contrast}`);
  if (ctx.lyric) lines.push(`Bölümün seçili sözü:\n${ctx.lyric.slice(0, LYRIC_MAX)}`);
  if (ctx.style) lines.push(`İstenen tarz: ${ctx.style.slice(0, STYLE_MAX)}`);
  return { system: SYSTEM, user: lines.join('\n') };
}

/** Parses the model's JSON reply; null when unusable. Text stays plain (rendered escaped). */
export function parseAiReply(text: string): AiReply | null {
  const unfenced = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data: unknown;
  try {
    data = JSON.parse(unfenced);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { explanation, variations } = data as { explanation?: unknown; variations?: unknown };
  if (typeof explanation !== 'string' || explanation.trim() === '') return null;
  const vars = Array.isArray(variations)
    ? variations
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
        .slice(0, VARIATIONS)
        .map((v) => v.trim().slice(0, VARIATION_MAX))
    : [];
  return { explanation: explanation.trim().slice(0, EXPLANATION_MAX), variations: vars };
}
