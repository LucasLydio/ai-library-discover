import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';

try {
  const indexing = parseEnv(await readFile(new URL('../.env.indexing', import.meta.url), 'utf8'));
  const web = parseEnv(await readFile(new URL('../.env.web', import.meta.url), 'utf8'));
  // Explicit allowlist: the web process never receives INDEX_DATABASE_URL or demo passwords.
  const env = { ...process.env, ENABLE_AI_SEARCH: 'true', BOOK_ONLY: 'true', HOST: '127.0.0.1', PORT: '8088',
    PUBLIC_ORIGIN: 'http://localhost:8088', NG_ALLOWED_HOSTS: 'localhost,127.0.0.1',
    DATABASE_URL: indexing.SEARCH_DATABASE_URL, SEARCH_DATABASE_URL: indexing.SEARCH_DATABASE_URL,
    OPENAI_API_KEY: indexing.OPENAI_API_KEY, EMBEDDING_MODEL: indexing.EMBEDDING_MODEL,
    AUTH_DATABASE_URL: web.AUTH_DATABASE_URL, AI_GLOBAL_DAILY_LIMIT: web.AI_GLOBAL_DAILY_LIMIT,
    AI_READER_DAILY_LIMIT: web.AI_READER_DAILY_LIMIT };
  for (const key of ['INDEX_DATABASE_URL', 'DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'READER_PASSWORD']) delete env[key];
  try {
    const admin=parseEnv(await readFile(new URL('../.env.admin',import.meta.url),'utf8'));
    env.ENABLE_ADMIN_IMPORT=admin.ENABLE_ADMIN_IMPORT;
    env.CATALOG_ADMIN_DATABASE_URL=admin.CATALOG_ADMIN_DATABASE_URL;
  } catch(error) {if(error.code!=='ENOENT')throw error;}
  const child = spawn(process.execPath, ['dist/angular-rendering-lab/server/server.mjs'], { env, stdio: 'inherit' });
  child.on('exit', code => { process.exitCode = code ?? 1; });
} catch { console.error('Run local web setup and build before starting the protected demo.'); process.exitCode = 1; }
