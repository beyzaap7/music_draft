/** One adapter for the free AI model; chosen by server env (AI_PROVIDER, AI_API_KEY, AI_MODEL). */
export type AiProvider = {
  name: 'gemini' | 'groq' | 'fake';
  complete(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string>;
};

type Env = Record<string, string | undefined>;

const DEFAULT_MODEL = { gemini: 'gemini-2.5-flash', groq: 'llama-3.3-70b-versatile' } as const;
// Room for thinking models; flash models get thinking turned off (thinking tokens count against this cap).
const MAX_TOKENS = 2048;

/** Canned reply for dev and e2e; names the requested style so its way through the prompt is visible. */
function fakeReply(user: string): string {
  const style = user.match(/^İstenen tarz: (.+)$/m)?.[1];
  return JSON.stringify({
    explanation: `Örnek açıklama${style ? ` (${style})` : ''}: bu öneri bölümü tanıdık ama taze kılar.`,
    variations: ['Nakaratta davulu ikiye katla.', 'İlk satırı yalnızca gitarla başlat.'],
  });
}

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok) throw new Error(`ai_http_${res.status}`);
  return res.json();
}

function requireText(text: unknown): string {
  if (typeof text !== 'string' || text === '') throw new Error('ai_empty');
  return text;
}

/** The configured provider, or null when AI is off (no key, unknown provider). */
export function getProvider(env: Env = process.env, fetchImpl: typeof fetch = fetch): AiProvider | null {
  const name = env.AI_PROVIDER || 'gemini';
  if (name === 'fake') return { name: 'fake', complete: async ({ user }) => fakeReply(user) };
  const key = env.AI_API_KEY;
  if (!key) return null;

  if (name === 'gemini') {
    const model = env.AI_MODEL || DEFAULT_MODEL.gemini;
    return {
      name: 'gemini',
      async complete({ system, user }, signal) {
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.7,
                maxOutputTokens: MAX_TOKENS,
                ...(model.includes('flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
              },
            }),
          },
        );
        const data = (await readJson(res)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        return requireText(data.candidates?.[0]?.content?.parts?.[0]?.text);
      },
    };
  }

  if (name === 'groq') {
    const model = env.AI_MODEL || DEFAULT_MODEL.groq;
    return {
      name: 'groq',
      async complete({ system, user }, signal) {
        const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.7,
            max_tokens: MAX_TOKENS,
          }),
        });
        const data = (await readJson(res)) as { choices?: { message?: { content?: string } }[] };
        return requireText(data.choices?.[0]?.message?.content);
      },
    };
  }

  return null;
}
