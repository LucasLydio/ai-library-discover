import pg from 'pg';
import { loadLocalIndexingEnv } from './local-indexing-env.mjs';
import { createEmbeddingProvider } from './embedding-provider.mjs';
import { searchBooks, validateSearch } from './semantic-search.mjs';

let client;
try {
  const query = process.argv.slice(2).join(' ');
  validateSearch(query, 5);
  await loadLocalIndexingEnv();
  if (!process.env.SEARCH_DATABASE_URL) throw new Error('SEARCH_DATABASE_URL is required');
  const provider = createEmbeddingProvider();
  client = new pg.Client({ connectionString: process.env.SEARCH_DATABASE_URL, connectionTimeoutMillis: 5000 });
  await client.connect();
  await client.query("SET default_transaction_read_only=on");
  await client.query("SET statement_timeout='5s'");
  console.log(JSON.stringify(await searchBooks(client, provider, query), null, 2));
} catch (error) {
  // Never dump raw provider responses, query parameters, or connection credentials.
  const safe = /^(Enter a book request|SEARCH_DATABASE_URL|OPENAI_API_KEY)/.test(error.message)
    || /^provider_http_\d{3}$|^invalid_embedding$/.test(error.message);
  console.error(safe ? error.message : 'Search unavailable; check database connectivity and provider access');
  process.exitCode = 1;
} finally { if (client) await client.end(); }
