import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { indexBooks } from '../../db/index-books.mjs';
import { searchBooks } from '../../db/semantic-search.mjs';

test('indexing retries failures, skips ready records, and invalidates edited metadata',
  { skip: !process.env.INDEX_TEST_DATABASE_URL }, async () => {
    // Explicit disposable test DB only; isolate fixtures in their own schema.
    const client = new pg.Client({ connectionString: process.env.INDEX_TEST_DATABASE_URL });
    const schema = `index_test_${randomUUID().replaceAll('-', '')}`;
    await client.connect();
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS vector');
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema},public`);
      for (const file of ['003_books.sql', '004_embeddings.sql']) {
        await client.query(await readFile(new URL(`../../db/${file}`, import.meta.url), 'utf8'));
      }
      const { rows: [book] } = await client.query(`INSERT INTO books(slug,import_key,source_name,title,author,description)
        VALUES('synthetic-fixture','synthetic-fixture','Test only','Fixture','Fixture','Synthetic test metadata') RETURNING id`);
      let calls = 0;
      const provider = { model: 'test-model', embed: async () => { calls++; return Array(1536).fill(0.1); } };
      assert.equal((await indexBooks(client, provider)).ready, 1);
      assert.equal((await indexBooks(client, provider)).ready, 0);
      assert.equal(calls, 1);
      let searches = 0;
      const searchProvider = { model: 'test-model', embed: async () => { searches++; return Array(1536).fill(0.1); } };
      const match = await searchBooks(client, searchProvider, 'A natural language request', 1);
      assert.equal(match.books[0].slug, 'synthetic-fixture');
      assert.ok(match.books[0].similarity > 0.99);
      assert.deepEqual(match.coverage,{total:1,indexed:1});
      assert.equal(searches, 1);
      assert.equal((await searchBooks(client, { ...searchProvider, model: 'incompatible-model' }, 'Find books')).status, 'not_indexed');
      assert.equal(searches, 1, 'No provider charge for an incompatible or empty index');
      await assert.rejects(searchBooks(client, searchProvider, 'x'), /3 and 500/);
      assert.equal(searches, 1, 'Invalid input never reaches provider');
      await assert.rejects(searchBooks(client, { model: 'test-model', embed: async () => { throw Error('provider offline'); } }, 'Find books'), /provider offline/);
      await assert.rejects(searchBooks(client, { model: 'test-model', embed: async () => [1] }, 'Find books'), /invalid_embedding/);
      const orthogonal=Array(1536).fill(0);orthogonal[0]=1;
      const unrelated=await searchBooks(client,{model:'test-model',embed:async()=>orthogonal},'Out of catalog');
      assert.equal(unrelated.status,'no_match');
      assert.deepEqual(unrelated.books,[]);
      await client.query("UPDATE books SET cover_url='https://example.test/image' WHERE id=$1", [book.id]);
      assert.equal((await indexBooks(client, provider)).ready, 0);
      await client.query("UPDATE books SET description='Changed fixture' WHERE id=$1", [book.id]);
      assert.equal((await client.query('SELECT * FROM book_embeddings')).rowCount, 0);
      assert.equal((await indexBooks(client, { model: 'test-model', embed: async () => { throw Error('test failure'); } })).failed, 1);
      assert.equal((await client.query('SELECT indexing_status FROM books')).rows[0].indexing_status, 'failed');
      assert.equal((await indexBooks(client, provider)).ready, 1);
      assert.equal((await indexBooks(client, { ...provider, model: 'new-model' })).ready, 1);
      await client.query("UPDATE books SET description='Before concurrent edit' WHERE id=$1", [book.id]);
      const editingProvider = { ...provider, embed: async () => {
        await client.query("UPDATE books SET description='Concurrent edit' WHERE id=$1", [book.id]);
        return Array(1536).fill(0.1);
      } };
      assert.equal((await indexBooks(client, editingProvider)).stale, 1);
      assert.equal((await client.query('SELECT indexing_status FROM books')).rows[0].indexing_status, 'pending');
    } finally {
      await client.query('ROLLBACK');
      await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await client.end();
    }
  });
