import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

try {
  const indexing = parseEnv(await readFile(new URL('../.env.indexing', import.meta.url),'utf8'));
  const web = parseEnv(await readFile(new URL('../.env.web', import.meta.url),'utf8'));
  const containerUrl = value => {
    const url = new URL(value);
    if (!['localhost','127.0.0.1'].includes(url.hostname) || url.port !== '5434' || url.pathname !== '/library') throw Error('Expected local Compose database');
    url.hostname = 'db'; url.port = '5432';
    return url.toString();
  };
  if (!indexing.OPENAI_API_KEY) throw Error('Missing local key');
  const search = containerUrl(indexing.SEARCH_DATABASE_URL);
  const env = {
    ENABLE_AI_SEARCH: 'true', HOST: '0.0.0.0', PUBLIC_ORIGIN: 'http://localhost:8088',
    NG_ALLOWED_HOSTS: 'localhost,127.0.0.1', DATABASE_URL: search, SEARCH_DATABASE_URL: search,
    AUTH_DATABASE_URL: containerUrl(web.AUTH_DATABASE_URL), OPENAI_API_KEY: indexing.OPENAI_API_KEY,
    EMBEDDING_MODEL: indexing.EMBEDDING_MODEL || 'text-embedding-3-small',
    AI_GLOBAL_DAILY_LIMIT: web.AI_GLOBAL_DAILY_LIMIT || '50', AI_READER_DAILY_LIMIT: web.AI_READER_DAILY_LIMIT || '10',
  };
  try {
    const admin=parseEnv(await readFile(new URL('../.env.admin',import.meta.url),'utf8'));
    env.ENABLE_ADMIN_IMPORT='true';
    env.CATALOG_ADMIN_DATABASE_URL=containerUrl(admin.CATALOG_ADMIN_DATABASE_URL);
    const worker=parseEnv(await readFile(new URL('../.env.worker',import.meta.url),'utf8'));
    const workerEnv={INDEX_DATABASE_URL:containerUrl(worker.INDEX_DATABASE_URL),OPENAI_API_KEY:worker.OPENAI_API_KEY,
      EMBEDDING_MODEL:worker.EMBEDDING_MODEL,INDEX_DAILY_LIMIT:worker.INDEX_DAILY_LIMIT};
    await writeFile(new URL('../.env.worker.compose',import.meta.url),Object.entries(workerEnv).map(([key,value])=>`${key}=${JSON.stringify(value.replaceAll('$','$$'))}`).join('\n')+'\n',{mode:0o600});
  } catch(error) { if(error.code!=='ENOENT')throw error; }
  const content = '# Generated local runtime secrets. Never commit or print this file.\n' +
    Object.entries(env).map(([key,value]) => `${key}=${JSON.stringify(value.replaceAll('$','$$'))}`).join('\n')+'\n';
  await writeFile(new URL('../.env.compose', import.meta.url), content, {mode:0o600});
  console.log('Local Compose runtime configuration prepared; secrets not displayed or included in image build.');
} catch { console.error('Compose setup failed. Check local indexing/web configuration; no secrets printed.'); process.exitCode=1; }
