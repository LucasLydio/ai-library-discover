import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { JSDOM } from 'jsdom';

test('book-only staging serves SSR and hides the legacy API', async () => {
  const port = 43993;
  const server = spawn(process.execPath, ['dist/angular-rendering-lab/server/server.mjs'], {
    env: { ...process.env, PORT: String(port), BOOK_ONLY: 'true', DATABASE_URL: '' },
    stdio: 'pipe',
  });
  const get = path => fetch(`http://127.0.0.1:${port}${path}`);
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw new Error('Server exited before startup');
      try { ready = (await get('/health')).ok; if (ready) break; } catch { /* still starting */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'server should become healthy');
    const home = await get('/');
    assert.equal(home.status, 200);
    const doc = new JSDOM(await home.text()).window.document;
    assert.equal(doc.title, 'Book discovery | Library');
    assert.match(doc.querySelector('app-root').textContent, /catalog temporarily unavailable/i);
    assert.equal((await get('/api/books')).status, 503);
    assert.equal((await get('/legacy/events')).status, 404);
    assert.equal((await get('/api/events')).status, 404);
    assert.equal((await get('/api/organizer/events')).status, 404);
    assert.equal((await get('/missing')).status, 404);
  } finally {
    server.kill();
  }
});
