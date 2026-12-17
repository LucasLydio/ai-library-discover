import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { createEmbeddingProvider } from './embedding-provider.mjs';
import { indexBooks } from './index-books.mjs';

export function dailyIndexLimit(env = process.env) {
  const value = Number(env.INDEX_DAILY_LIMIT ?? 100);
  if (!Number.isInteger(value) || value < 1 || value > 1000) throw Error('INDEX_DAILY_LIMIT must be 1-1000');
  return value;
}

// One process owns this session lock. A terminated worker releases it, allowing
// a later scheduled execution to resume its persisted running job.
export async function processImportJob(client, provider, dailyLimit = 100) {
  dailyIndexLimit({INDEX_DAILY_LIMIT:dailyLimit});
  const lock = await client.query('SELECT pg_try_advisory_lock(713824) AS acquired');
  if (!lock.rows[0].acquired) return {state:'busy'};
  let job;
  try {
    const {rows} = await client.query(`SELECT id,state FROM catalog_import_jobs WHERE state IN ('running','queued') ORDER BY created_at LIMIT 1`);
    job = rows[0];
    if (!job) return {state:'idle'};
    await client.query(`UPDATE catalog_import_jobs SET state='running',attempts=attempts+CASE WHEN state='queued' THEN 1 ELSE 0 END,updated_at=now() WHERE id=$1`,[job.id]);
    const items = await client.query('SELECT book_id FROM catalog_import_items WHERE job_id=$1',[job.id]);
    let budgetExhausted = false;
    const guarded = {model:provider.model,embed:async content => {
      // Atomic reservation before each call, including failures/crash retries.
      const reservation = await client.query(`INSERT INTO catalog_index_usage(day,used) VALUES((now() AT TIME ZONE 'UTC')::date,1)
        ON CONFLICT(day) DO UPDATE SET used=catalog_index_usage.used+1 WHERE catalog_index_usage.used<$1 RETURNING used`,[dailyLimit]);
      if (!reservation.rowCount) { budgetExhausted=true; throw Error('index_daily_limit'); }
      return provider.embed(content);
    }};
    const summary = await indexBooks(client,guarded,100,items.rows.map(row=>row.book_id));
    const state = summary.failed || summary.stale ? 'failed' : 'completed';
    const error = budgetExhausted ? 'index_daily_limit' : summary.failed ? 'indexing_failed' : summary.stale ? 'metadata_changed' : null;
    await client.query('UPDATE catalog_import_jobs SET state=$2,error_code=$3,updated_at=now() WHERE id=$1',[job.id,state,error]);
    return {id:job.id,state,...summary};
  } catch {
    // Provider details and credentials must never enter logs or job status.
    if (job) await client.query("UPDATE catalog_import_jobs SET state='failed',error_code='worker_unavailable',updated_at=now() WHERE id=$1",[job.id]);
    return {state:'failed'};
  } finally { await client.query('SELECT pg_advisory_unlock(713824)'); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let client;
  try {
    if (!process.env.INDEX_DATABASE_URL) throw Error('Worker database is required');
    const limit=dailyIndexLimit();
    const provider=createEmbeddingProvider();
    client=new pg.Client({connectionString:process.env.INDEX_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:10000});
    await client.connect();
    do {
      const result=await processImportJob(client,provider,limit);
      console.log(JSON.stringify(result));
      if(process.argv.includes('--watch')) await new Promise(resolve=>setTimeout(resolve,5000));
      else { if(result.state==='failed') process.exitCode=1; break; }
    } while(true);
  } catch { console.error('Catalog worker unavailable; check private configuration'); process.exitCode=1; }
  finally { await client?.end(); }
}
