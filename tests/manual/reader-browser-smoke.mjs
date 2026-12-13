// Explicit opt-in: real local sign-in and ONE paid embedding request.
// Never executed by CI; credentials are loaded without being logged.
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';

const env = parseEnv(await readFile(new URL('../../.env.reader', import.meta.url), 'utf8'));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto('http://localhost:8088/');
  await page.getByText(/Sign in to use AI discovery/).click();
  await page.getByLabel('Email', { exact: true }).fill(env.READER_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(env.READER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
  const before = await (await page.request.get('http://localhost:8088/api/reader/session')).json();
  await page.getByRole('button', { name: 'Start with Python' }).click();
  await expect(page.getByLabel('What would you like to read?', { exact: true })).toHaveValue(/Python/);
  assert.equal((await (await page.request.get('http://localhost:8088/api/reader/session')).json()).quota.remaining,before.quota.remaining,'Prompt selection must not spend quota');
  const responsePromise = page.waitForResponse(r => r.url().endsWith('/api/reader/search') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Find my books', exact: false }).click();
  const response = await responsePromise;
  assert.equal(response.status(), 200, 'Protected search must succeed');
  const body = await response.json();
  assert.ok(body.books[0].title.includes('Automate the Boring Stuff'));
  assert.equal(body.quota.remaining,before.quota.remaining-1);
  await page.getByRole('heading', { name: 'Your next chapter', exact: true }).waitFor();
  await expect(page.locator('.quota-label')).toContainText(new RegExp(`${body.quota.remaining}\\s*of\\s*${body.quota.limit}`));
  await mkdir('tmp', { recursive: true });
  await page.screenshot({ path: 'tmp/discovery-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, 'Mobile page must not scroll horizontally');
  await page.screenshot({ path: 'tmp/discovery-mobile.png', fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByText(/Sign in to use AI discovery/).waitFor();
  console.log('PASS: sign-in, prompt chips without quota spend, real search (Python automation ranked first), accurate quota update, mobile layout, session restoration, sign-out.');
} finally { await browser.close(); }
