import { defineConfig, devices } from '@playwright/test';

const port = '5174';

export default defineConfig({
  testDir: 'e2e',
  updateSnapshots: 'none',
  use: { baseURL: `http://localhost:${port}` },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
  },
});
