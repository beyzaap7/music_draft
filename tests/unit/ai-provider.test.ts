import { getProvider } from '@/lib/ai/provider';
import { parseAiReply } from '@/lib/ai/prompt';

const prompt = { system: 'S', user: 'U' };
const signal = new AbortController().signal;

function stubFetch(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

it('is off without a key', () => {
  expect(getProvider({ AI_PROVIDER: 'gemini' })).toBeNull();
  expect(getProvider({})).toBeNull();
});

it('is off for an unknown provider', () => {
  expect(getProvider({ AI_PROVIDER: 'other', AI_API_KEY: 'k' })).toBeNull();
});

it('fake provider returns a parseable reply', async () => {
  const p = getProvider({ AI_PROVIDER: 'fake' })!;
  expect(p.name).toBe('fake');
  const reply = parseAiReply(await p.complete(prompt, signal));
  expect(reply?.explanation.startsWith('Örnek açıklama')).toBe(true);
});

it('gemini sends the key in a header and reads the text', async () => {
  const { calls, impl } = stubFetch({ candidates: [{ content: { parts: [{ text: 'OUT' }] } }] });
  const p = getProvider({ AI_PROVIDER: 'gemini', AI_API_KEY: 'secret' }, impl)!;
  expect(await p.complete(prompt, signal)).toBe('OUT');
  expect(calls[0].url).toContain('models/gemini-2.5-flash:generateContent');
  expect(calls[0].url).not.toContain('secret');
  expect((calls[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret');
  const body = JSON.parse(calls[0].init.body as string);
  expect(body.systemInstruction.parts[0].text).toBe('S');
  expect(body.contents[0].parts[0].text).toBe('U');
});

it('gemini is the default provider and AI_MODEL overrides the model', async () => {
  const { calls, impl } = stubFetch({ candidates: [{ content: { parts: [{ text: 'OUT' }] } }] });
  await getProvider({ AI_API_KEY: 'k', AI_MODEL: 'gemini-x' }, impl)!.complete(prompt, signal);
  expect(calls[0].url).toContain('models/gemini-x:generateContent');
});

it('groq posts an OpenAI-style request', async () => {
  const { calls, impl } = stubFetch({ choices: [{ message: { content: 'OUT' } }] });
  const p = getProvider({ AI_PROVIDER: 'groq', AI_API_KEY: 'k' }, impl)!;
  expect(await p.complete(prompt, signal)).toBe('OUT');
  expect(calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
  expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k');
  const body = JSON.parse(calls[0].init.body as string);
  expect(body.model).toBe('llama-3.3-70b-versatile');
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages).toEqual([
    { role: 'system', content: 'S' },
    { role: 'user', content: 'U' },
  ]);
});

it('rejects on a non-2xx response', async () => {
  const { impl } = stubFetch({ error: 'rate' }, 429);
  await expect(getProvider({ AI_PROVIDER: 'groq', AI_API_KEY: 'k' }, impl)!.complete(prompt, signal)).rejects.toThrow();
});

it('rejects when the response has no text', async () => {
  const { impl } = stubFetch({ candidates: [] });
  await expect(getProvider({ AI_API_KEY: 'k' }, impl)!.complete(prompt, signal)).rejects.toThrow();
});

it('gemini flash turns thinking off so it cannot eat the output budget', async () => {
  const { calls, impl } = stubFetch({ candidates: [{ content: { parts: [{ text: 'OUT' }] } }] });
  await getProvider({ AI_API_KEY: 'k' }, impl)!.complete(prompt, signal);
  const cfg = JSON.parse(calls[0].init.body as string).generationConfig;
  expect(cfg.thinkingConfig).toEqual({ thinkingBudget: 0 });
  expect(cfg.maxOutputTokens).toBeGreaterThanOrEqual(1024);
});

it('a non-flash gemini model keeps its default thinking', async () => {
  const { calls, impl } = stubFetch({ candidates: [{ content: { parts: [{ text: 'OUT' }] } }] });
  await getProvider({ AI_API_KEY: 'k', AI_MODEL: 'gemini-2.5-pro' }, impl)!.complete(prompt, signal);
  expect(JSON.parse(calls[0].init.body as string).generationConfig.thinkingConfig).toBeUndefined();
});
