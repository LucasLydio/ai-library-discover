// UI-only boundary checks: mocked session snapshots, no credentials or paid calls.
import { chromium, expect } from '@playwright/test';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let remaining = 0, sharedAvailable = true;
  await page.route('**/api/reader/session', route => route.fulfill({ json: {
    enabled: true, authenticated: true, email: 'ui-test@example.test', csrfToken: 'test-only',
    quota: { used: 10-remaining, limit: 10, remaining, resetsAt: '2099-01-01T00:00:00Z', sharedAvailable },
  } }));
  await page.goto('http://localhost:8088/');
  await page.getByRole('button',{name:'Start with Python'}).click();
  await expect(page.getByLabel('What would you like to read?')).toHaveValue(/Python/);
  await expect(page.locator('.quota-label')).toContainText(/0\s*of\s*10/);
  await expect(page.getByRole('button',{name:'Find my books'})).toBeDisabled();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value','0');
  remaining = 2;
  await page.reload();
  await expect(page.locator('.quota-low')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value','2');
  sharedAvailable = false;
  await page.reload();
  await expect(page.locator('.shared-limit')).toBeVisible();
  await page.getByLabel('What would you like to read?').fill('I want to learn Python');
  await expect(page.getByRole('button',{name:'Find my books'})).toBeDisabled();
  console.log('PASS: empty, low, shared-exhausted quota states; remaining progress; search disabled when unavailable. No paid calls.');
} finally { await browser.close(); }
