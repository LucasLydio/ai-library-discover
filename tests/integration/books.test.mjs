import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import pg from 'pg';

const runImport = (file, source) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['db/import-books.mjs', file, '--source', source], { env: process.env });
  let output = '';
  child.stdout.on('data', chunk => output += chunk);
  child.stderr.on('data', chunk => output += chunk);
  child.on('error', reject);
  child.on('close', code => code === 0 ? resolve(output) : reject(new Error(output)));
});

test('real catalog import is idempotent and books render in initial SSR HTML', { skip: !process.env.DATABASE_URL }, async () => {
  const source = `test-catalog-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const folder = await mkdtemp(join(tmpdir(), 'book-import-test-'));
  const file = join(folder, 'books.csv');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const port = 43994;
  let server;
  try {
    await writeFile(file, 'title,author,description,source_id,isbn,subjects,language,publication_year\n"Catalog test book","Test author","A test-only catalog description",source-1,,History;Adventure,en,2020\n');
    assert.match(await runImport(file, source), /inserted 1; already present 0/);
    assert.match(await runImport(file, source), /inserted 0; already present 1/);
    const row = await pool.query('SELECT slug FROM books WHERE source_name=$1', [source]);
    assert.equal(row.rowCount, 1);
    const get = path => fetch(`http://127.0.0.1:${port}${path}`);
    server = spawn(process.execPath, ['dist/angular-rendering-lab/server/server.mjs'], { env: { ...process.env, PORT: String(port), BOOK_ONLY: 'true' }, stdio: 'pipe' });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw new Error('Server exited before startup');
      try { ready = (await get('/health')).ok; if (ready) break; } catch { /* still starting */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready);
    const home = await get('/');
    assert.equal(home.status, 200);
    assert.match(new JSDOM(await home.text()).window.document.querySelector('app-root').textContent, /Catalog test book/);
    const detail = await get(`/books/${row.rows[0].slug}`);
    assert.equal(detail.status, 200);
    const doc = new JSDOM(await detail.text()).window.document;
    assert.match(doc.title, /Catalog test book by Test author/);
    assert.match(doc.querySelector('app-root').textContent, /A test-only catalog description/);
    assert.equal((await get('/books/missing')).status, 404);
    assert.equal((await get('/api/events')).status, 404);
  } finally {
    server?.kill();
    await pool.query('DELETE FROM books WHERE source_name=$1', [source]);
    await pool.end();
    await unlink(file);
    await rmdir(folder);
  }
});
