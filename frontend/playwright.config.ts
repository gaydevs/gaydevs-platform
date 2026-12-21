import { defineConfig } from '@playwright/test'

// Roda contra o stack de desenvolvimento já no ar (Docker ou local), com o seed de desenvolvimento.
// Endereços diferentes: E2E_BASE_URL e E2E_MAILPIT_URL.
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  globalSetup: './e2e/global-setup.ts',
  outputDir: './test-results',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173/gaydevs/platform/',
    storageState: './test-results-auth/admin.json',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
})
