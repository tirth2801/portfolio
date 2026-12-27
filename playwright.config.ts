import { defineConfig, devices } from '@playwright/test';

const PORT = 4329;

// Tests run against the production build, so they cover what actually deploys.
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // Skips the boot overlay and the typewriter. boot.spec.ts turns motion back on.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /phone\.spec/ },
    { name: 'android', use: { ...devices['Pixel 7'] }, testIgnore: /(desktop|worker)\.spec/ },
    { name: 'iphone', use: { ...devices['iPhone 15'] }, testIgnore: /(desktop|worker)\.spec/ },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
