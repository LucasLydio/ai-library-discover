import { test, expect } from '@playwright/test';

test('book landing page is usable after SSR hydration', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Book discovery | Library');
  await expect(page.getByRole('heading', {
    level: 1,
    name: /Somewhere on these shelves,\s*your next chapter awaits\./i,
  })).toBeVisible();
  await expect(page.getByText(process.env.DATABASE_URL ? 'The catalog is being prepared.' : 'Catalog temporarily unavailable.')).toBeVisible();
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL('/');
});

test('book landing page is readable without JavaScript on mobile', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByText(process.env.DATABASE_URL ? 'The catalog is being prepared.' : 'Catalog temporarily unavailable.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await context.close();
  }
});
