// All reader/search/logout responses are intercepted. ZERO model API calls.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { validateCatalog } from '../../db/book-csv.mjs';

// Use the existing sourced catalog, not invented book fixtures or a live DB.
const catalog = validateCatalog(await readFile(new URL('../../data/free-tech-books.csv', import.meta.url),'utf8'),'Official free tech books');
assert.equal(catalog.errors.length,0);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const books = catalog.books.slice(0,5);
  let authenticated = true, requests = 0;
  const quota = remaining => ({ used: 10-remaining, remaining, limit: 10, resetsAt: '2099-01-01T00:00:00Z', sharedAvailable: true });
  await page.route('**/api/reader/session', route => route.fulfill({ json: { enabled: true, authenticated, email: 'reader@example.test', csrfToken: 'mock-only', quota: quota(5) } }));
  await page.route('**/api/reader/search', route => { requests++; return route.fulfill({ json: { books, quota: quota(4) } }); });
  await page.route('**/api/reader/logout', route => { authenticated = false; return route.fulfill({ json: { authenticated: false } }); });
  await page.goto('http://localhost:8088/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('header').getByRole('button',{name:'Sign out'})).toBeVisible();
  await expect(page.locator('.discovery-hero').getByRole('button',{name:'Sign out'})).toHaveCount(0);
  await expect(page.locator('.quota-label')).toContainText(/5\s*of\s*10/);
  const searchRect = await page.locator('.search-workspace').boundingBox();
  const quotaRect = await page.locator('.quota-card').boundingBox();
  assert.ok(quotaRect.x >= searchRect.x+searchRect.width, 'Quota card must be to the right on desktop');
  await page.getByRole('button',{name:'Start with Python'}).click();
  await expect(page.getByLabel('What would you like to read?')).toHaveValue(/Python/);
  assert.equal(requests,0,'Selecting suggestions must not search');
  const submit = page.getByRole('button',{name:'Find my books',exact:true});
  const buttonRect = await submit.boundingBox();
  assert.ok(buttonRect.width>=44 && buttonRect.height>=44);
  assert.equal((await submit.innerText()).trim(),'','Submit must be icon-only');
  await submit.click();
  await expect(page.getByRole('heading',{name:'Your next chapter',exact:true})).toBeVisible();
  await expect(page.locator('.match-cover img')).toHaveCount(books.length);
  await page.locator('.match-cover img').evaluateAll(images => images.forEach(img => img.loading='eager'));
  await page.locator('.match-card').first().scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('.match-cover img').first().evaluate(img => img.complete && img.naturalWidth>0), {timeout:15000}).toBe(true);
  const coversFill = await page.locator('.match-cover img').evaluateAll(images => images.every(img => {
    const image = img.getBoundingClientRect(), panel = img.parentElement.getBoundingClientRect();
    return Math.abs(image.width-panel.width)<1 && Math.abs(image.height-panel.height)<1 && getComputedStyle(img).objectFit==='cover';
  }));
  assert.equal(coversFill,true,'Book images must fill every cover panel without padding');
  await page.evaluate(() => { document.querySelectorAll('img').forEach(img => img.loading='eager'); window.scrollTo(0,0); });
  await mkdir('tmp',{recursive:true});
  await page.screenshot({path:'tmp/discovery-layout-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:'tmp/discovery-layout-mobile.png',fullPage:true});
  await page.locator('header').getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByText(/Sign in to use AI discovery/)).toBeVisible();
  await expect(page.locator('.match-card')).toHaveCount(0);
  assert.equal(requests,1,'Exactly one browser-intercepted mock search');
  console.log('PASS: icon-only 46px submit; header sign-out; separate right-hand quota; edge-to-edge covers; mobile layout; sign-out clears results. All reader/search requests intercepted; no real quota writes or paid calls.');
} finally { await browser.close(); }
