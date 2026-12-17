import { readFile } from 'node:fs/promises';
import pg from 'pg';

export const releaseMigrations = ['003_books.sql','004_embeddings.sql','005_reader_search.sql','006_recommendation_feedback.sql','007_catalog_admin.sql'];
// A separate, privileged release job runs this. Never execute from web startup.
if (!process.env.MIGRATION_DATABASE_URL) throw Error('MIGRATION_DATABASE_URL is required');
const client = new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL,connectionTimeoutMillis:5000});
try {
  await client.connect();
  await client.query('SELECT pg_advisory_lock(713826)');
  for (const file of [...releaseMigrations,'indexer-permissions.sql','admin-permissions.sql','runtime-permissions.sql']) {
    await client.query(await readFile(new URL(`./${file}`,import.meta.url),'utf8'));
  }
  console.log('Additive release migrations applied; provision runtime logins separately.');
} catch { console.error('Release migration failed; no credentials displayed'); process.exitCode=1; }
finally { await client.end(); }
