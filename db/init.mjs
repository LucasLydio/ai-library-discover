import { readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try { for (const file of ['001_initial.sql', '002_events.sql', '003_books.sql']) await pool.query(await readFile(new URL(`./${file}`, import.meta.url), 'utf8')); console.log('Initial schema applied.'); }
finally { await pool.end(); }
