import pg from 'pg';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from '../src/server/reader-security.mjs';

const client = new pg.Client({ connectionString: 'postgresql://library:library-local-only@127.0.0.1:5434/library', connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  await client.query(await readFile(new URL('./005_reader_search.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('./006_recommendation_feedback.sql', import.meta.url), 'utf8'));
  const existing = await client.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='library_web_auth'");
  if (existing.rows.some(r => r.rolsuper || r.rolcreatedb || r.rolcreaterole)) throw Error('Existing auth role is privileged');
  if (!existing.rowCount) await client.query('CREATE ROLE library_web_auth LOGIN');
  const authPassword = randomBytes(32).toString('hex');
  await client.query(`ALTER ROLE library_web_auth PASSWORD '${authPassword}'`);
  await client.query('GRANT USAGE ON SCHEMA public TO library_web_auth');
  await client.query('GRANT SELECT ON reader_accounts TO library_web_auth');
  await client.query('GRANT SELECT,INSERT,UPDATE,DELETE ON reader_sessions,ai_usage_buckets,ai_request_leases TO library_web_auth');
  await client.query(await readFile(new URL('./feedback-permissions.sql', import.meta.url), 'utf8'));
  const email = 'reader@example.test', password = randomBytes(18).toString('base64url');
  const result = await client.query(`INSERT INTO reader_accounts(id,email,password_hash) VALUES($1,$2,$3)
    ON CONFLICT(email) DO NOTHING RETURNING id`, [randomUUID(), email, await hashPassword(password)]);
  if (result.rowCount) {
    await writeFile(new URL('../.env.reader', import.meta.url), `# Local demo credentials only; never share or commit.\nREADER_EMAIL=${email}\nREADER_PASSWORD=${password}\n`, { mode: 0o600 });
  }
  await writeFile(new URL('../.env.web', import.meta.url), `# Local web authentication configuration only.\nAUTH_DATABASE_URL=postgresql://library_web_auth:${authPassword}@127.0.0.1:5434/library\nAI_GLOBAL_DAILY_LIMIT=50\nAI_READER_DAILY_LIMIT=10\n`, { mode: 0o600 });
  console.log('Local web auth configured. Reader credentials are in ignored .env.reader; no secrets printed.');
} catch { console.error('Local web setup failed; no credentials printed'); process.exitCode = 1; }
finally { await client.end(); }
