// Local Compose only. Never accepts a cloud/admin URL from the environment.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';

const client = new pg.Client({ connectionString: 'postgresql://library:library-local-only@127.0.0.1:5434/library', connectionTimeoutMillis: 5000 });
const envFile = new URL('../.env.indexing', import.meta.url);
const password = randomBytes(32).toString('hex');
try {
  const env = await readFile(envFile, 'utf8');
  await client.connect();
  for (const file of ['003_books.sql', '004_embeddings.sql', 'indexer-permissions.sql']) {
    await client.query(await readFile(new URL(file, import.meta.url), 'utf8'));
  }
  const existing = await client.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='library_indexing_job'");
  if (existing.rows.some(row => row.rolsuper || row.rolcreatedb || row.rolcreaterole)) throw Error('Existing indexing login is privileged; refusing to reuse it');
  if (!existing.rowCount) await client.query('CREATE ROLE library_indexing_job LOGIN');
  await client.query(`ALTER ROLE library_indexing_job PASSWORD '${password}'`);
  await client.query('GRANT book_indexer TO library_indexing_job');
  const searchPassword = randomBytes(32).toString('hex');
  const reader = await client.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='library_search_job'");
  if (reader.rows.some(row => row.rolsuper || row.rolcreatedb || row.rolcreaterole)) throw Error('Existing search login is privileged');
  if (!reader.rowCount) await client.query('CREATE ROLE library_search_job LOGIN');
  await client.query(`ALTER ROLE library_search_job PASSWORD '${searchPassword}'`);
  await client.query('GRANT USAGE ON SCHEMA public TO library_search_job');
  await client.query('GRANT SELECT ON books,book_embeddings TO library_search_job');
  const searchAssignment = `SEARCH_DATABASE_URL=postgresql://library_search_job:${searchPassword}@127.0.0.1:5434/library`;
  const assignment = `INDEX_DATABASE_URL=postgresql://library_indexing_job:${password}@127.0.0.1:5434/library`;
  let updated = /^INDEX_DATABASE_URL=.*$/m.test(env) ? env.replace(/^INDEX_DATABASE_URL=.*$/m, assignment) : `${env}\n${assignment}\n`;
  updated = /^SEARCH_DATABASE_URL=.*$/m.test(updated) ? updated.replace(/^SEARCH_DATABASE_URL=.*$/m, searchAssignment) : `${updated}\n${searchAssignment}\n`;
  await writeFile(envFile, updated, { mode: 0o600 });
  console.log('Local migrations and indexer identity configured; connection saved without displaying credentials.');
} catch { console.error('Local indexer setup failed; credentials were not printed.'); process.exitCode = 1; }
finally { await client.end(); }
