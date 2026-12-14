import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:3000',
    // A fake microphone (a beep) for recorder tests; permission granted without a prompt.
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
  // AI_PROVIDER=fake: deterministic AI replies. A dev server you start yourself needs it too for e2e/ai-settings.
  webServer: { command: 'npm run dev', url: 'http://localhost:3000', reuseExistingServer: true, timeout: 120_000, env: { AI_PROVIDER: 'fake' } },
});
