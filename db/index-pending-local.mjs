// Explicit, bounded local maintenance task. Never runs automatically on import.
import pg from 'pg';
import { loadLocalIndexingEnv } from './local-indexing-env.mjs';
import { createEmbeddingProvider } from './embedding-provider.mjs';
import { indexBooks } from './index-books.mjs';

await loadLocalIndexingEnv();
const url = new URL(process.env.INDEX_DATABASE_URL);
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.port !== '5434' || url.pathname !== '/library') throw Error('Local library database required');
const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  const provider = createEmbeddingProvider();
  let calls = 0;
  const measured = { model: provider.model, embed: async text => {
    const result = await provider.embed(text);
    calls++;
    if (calls % 10 === 0) console.log(`Indexed ${calls} books in this bounded local run`);
    return result;
  } };
  const result = await indexBooks(client, measured, 100);
  console.log(JSON.stringify(result));
  if (result.failed) process.exitCode = 1;
} finally { await client.end(); }
