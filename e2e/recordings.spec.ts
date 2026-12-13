import { expect, test } from '@playwright/test';
import { localEnv } from './helpers';

test('storage cleanup cron requires the secret', async ({ request }) => {
  const denied = await request.get('/api/cron/storage-cleanup', { maxRedirects: 0 });
  expect(denied.status()).toBe(401);
  const ok = await request.get('/api/cron/storage-cleanup', { headers: { Authorization: `Bearer ${localEnv('CRON_SECRET')}` } });
  expect(ok.status()).toBe(200);
  expect(typeof (await ok.json()).removed).toBe('number');
});
