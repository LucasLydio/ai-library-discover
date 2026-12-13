import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: './tests/e2e', timeout: 30000, use: { baseURL: 'http://127.0.0.1:43992', ...devices['Desktop Chrome'] }, webServer: { command: 'node dist/angular-rendering-lab/server/server.mjs', url: 'http://127.0.0.1:43992/health', env: { PORT: '43992' }, reuseExistingServer: false, timeout: 30000 } });
