import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  preserveOutput: 'never',
  timeout: 30_000,
  use: { actionTimeout: 8_000 },
  reporter: 'list',
})
