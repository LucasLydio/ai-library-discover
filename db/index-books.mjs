import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { loadLocalIndexingEnv } from './local-indexing-env.mjs';
import { bookContent, contentHash, createEmbeddingProvider } from './embedding-provider.mjs';

// A session lock prevents overlapping jobs. No DB transaction is held during network calls.
export async function indexBooks(client, provider, limit = 20, bookIds = null) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('limit must be 1-1000');
  const lock = await client.query('SELECT pg_try_advisory_lock(713821) AS acquired');
  if (!lock.rows[0].acquired) throw new Error('Another indexing job is running');
  const summary = { ready: 0, failed: 0, stale: 0 };
  try {
    const { rows } = await client.query(`SELECT b.* FROM books b LEFT JOIN book_embeddings e ON e.book_id=b.id
      WHERE (b.indexing_status <> 'ready' OR e.book_id IS NULL OR e.model <> $1)
      AND ($3::bigint[] IS NULL OR b.id=ANY($3::bigint[])) ORDER BY b.id LIMIT $2`, [provider.model, limit, bookIds]);
    for (const book of rows) {
      const content = bookContent(book);
      try {
        const vector = await provider.embed(content);
        await client.query('BEGIN');
        const current = await client.query('SELECT * FROM books WHERE id=$1 FOR UPDATE', [book.id]);
        if (!current.rowCount || bookContent(current.rows[0]) !== content) {
          await client.query('ROLLBACK'); summary.stale++; continue;
        }
        await client.query(`INSERT INTO book_embeddings(book_id,embedding,model,content_hash) VALUES($1,$2::vector,$3,$4)
          ON CONFLICT(book_id) DO UPDATE SET embedding=EXCLUDED.embedding,model=EXCLUDED.model,
          content_hash=EXCLUDED.content_hash,indexed_at=now()`, [book.id, JSON.stringify(vector), provider.model, contentHash(content)]);
        await client.query("UPDATE books SET indexing_status='ready',indexing_error=NULL WHERE id=$1", [book.id]);
        await client.query('COMMIT'); summary.ready++;
      } catch (error) {
        const code = /^provider_http_\d{3}$|^invalid_embedding$/.test(error.message)
          ? error.message : ['TimeoutError', 'AbortError'].includes(error.name) ? 'provider_timeout'
          : error.message === 'fetch failed' ? 'provider_network_error' : 'indexing_failed';
        console.error(`Indexing stopped: ${code}`);
        await client.query('ROLLBACK');
        await client.query('BEGIN');
        try {
          const current = await client.query('SELECT * FROM books WHERE id=$1 FOR UPDATE', [book.id]);
          if (current.rowCount && bookContent(current.rows[0]) === content) {
            await client.query("UPDATE books SET indexing_status='failed',indexing_error=$2 WHERE id=$1", [book.id, code]);
          }
          await client.query('COMMIT');
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        summary.failed++;
        // Stop on provider/DB failure rather than burning the rest of the job allowance.
        break;
      }
    }
    return summary;
  } finally { await client.query('SELECT pg_advisory_unlock(713821)'); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await loadLocalIndexingEnv();
    if (!process.env.INDEX_DATABASE_URL) throw new Error('INDEX_DATABASE_URL is required (dedicated indexer identity)');
    const provider = createEmbeddingProvider();
    const client = new pg.Client({ connectionString: process.env.INDEX_DATABASE_URL, connectionTimeoutMillis: 5000 });
    await client.connect();
    try {
      const result = await indexBooks(client, provider, Number(process.env.INDEX_MAX_BOOKS || 20));
      console.log(JSON.stringify(result));
      if (result.failed) process.exitCode = 1;
    } finally { await client.end(); }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
