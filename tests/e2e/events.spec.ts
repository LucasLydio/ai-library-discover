import { test, expect } from '@playwright/test';
test('recommendations and navigation work without errors', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/legacy/events'); await page.getByLabel('WHAT ARE YOU CURIOUS ABOUT?').fill('performance'); await page.getByRole('button', { name: 'Find my fit' }).click(); await expect(page.getByRole('status')).toContainText('Matching events');
  await page.getByLabel('Suggested events').getByRole('link', { name: /Web Performance Meetup/ }).click();
  await expect(page).toHaveURL('/legacy/events/web-performance-meetup');
  const detailHeading = page.getByRole('heading', { level: 1, name: 'Web Performance Meetup', exact: true });
  await expect(detailHeading).toBeVisible();
  await expect(page).toHaveTitle('Web Performance Meetup | Gather'); await page.reload(); await expect(detailHeading).toHaveCount(1); expect(errors).toEqual([]);
});
test('direct event pages work without JavaScript', async ({ browser }) => { const context = await browser.newContext({ javaScriptEnabled: false }); const page = await context.newPage(); await page.goto('/legacy/events/angular-workshop'); await expect(page.getByRole('heading', { name: 'Angular Workshop' })).toBeVisible(); await context.close(); });
test('mobile listing has no horizontal overflow', async ({ page }) => { await page.setViewportSize({ width: 375, height: 812 }); await page.goto('/legacy/events'); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); });
test('registration reports backend failure', async ({ page }) => { await page.route('**/api/events/angular-workshop/registrations', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } })); await page.goto('/legacy/events/angular-workshop'); await page.getByLabel('Name').fill('Alex'); await page.getByLabel('Email').fill('alex@example.com'); await page.getByRole('button', { name: 'Register interest' }).click(); await expect(page.getByRole('status')).toContainText('temporarily unavailable'); });
test('hydration reuses the SSR event response', async ({ page }) => { let reads = 0; page.on('request', request => { if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/events/angular-workshop') reads++; }); await page.goto('/legacy/events/angular-workshop'); await page.getByLabel('Name').fill('Alex'); await expect(page.getByRole('heading', { name: 'Angular Workshop' })).toBeVisible(); expect(reads).toBe(0); });
test('organizers can review suggestions and save', async ({ page }) => {
  await page.route('**/api/organizer/classify', route => route.fulfill({ json: { category:'Workshop', level:'Beginner', topics:['Angular'], source:'rules' } }));
  await page.route('**/api/organizer/events', async route => { const data = route.request().postDataJSON(); expect(data.category).toBe('Workshop'); expect(data.topics).toEqual(['Angular']); await route.fulfill({ status:201, json:{slug:data.slug} }); });
  await page.goto('/legacy/organizer'); await page.getByLabel('Organizer access token').fill('test-token'); await page.getByLabel('URL slug').fill('test-workshop'); await page.getByLabel('Title').fill('Test workshop'); await page.getByLabel('Description').fill('A beginner Angular workshop'); await page.getByLabel('Details').fill('Build an application'); await page.getByLabel('Date').fill('2099-01-01'); await page.getByLabel('Location').fill('Online');
  await page.getByRole('button', {name:'Suggest category, level and topics'}).click(); await expect(page.getByRole('status')).toContainText('review before saving'); await page.getByRole('button', {name:'Create event'}).click(); await expect(page.getByRole('status')).toContainText('Event saved');
});
