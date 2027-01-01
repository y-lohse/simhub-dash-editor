import { defineConfig, devices } from '@playwright/test';

const port = '5174';

export default defineConfig({
  testDir: 'e2e',
  updateSnapshots: 'none',
  // So that CI can split the tests evenly over its machines, and not by file.
  fullyParallel: true,
  // Gives the time of each test, in CI too.
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}` },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
  },
});
