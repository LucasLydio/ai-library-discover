import { readFile } from 'node:fs/promises';
import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (migration administrator)');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL('./004_embeddings.sql', import.meta.url), 'utf8'));
  console.log('Embedding migration applied; no books or embeddings seeded.');
} finally { await pool.end(); }
