// Explicit local maintenance only. No public reset endpoint or automatic reset.
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import pg from 'pg';
import {readSearchQuota} from '../src/server/reader-security.mjs';

let client;
try {
  const env=parseEnv(await readFile(new URL('../.env.web',import.meta.url),'utf8'));
  const url=new URL(env.AUTH_DATABASE_URL);
  if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5434'||url.pathname!=='/library') throw Error('Local demo required');
  client=new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000});
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(713822)');
  const active=await client.query("SELECT id FROM ai_request_leases WHERE operation='search' AND expires_at>now()");
  if(active.rowCount) throw Error('Wait for active searches to finish');
  const {rows:[reader]}=await client.query('SELECT id FROM reader_accounts WHERE email=$1',['reader@example.test']);
  if(!reader) throw Error('Local demo reader missing');
  const {rows:[accounts]}=await client.query('SELECT count(*)::int AS total FROM reader_accounts');
  const keys=[`search:${reader.id}:day`,`search:${reader.id}:minute`];
  // Only reset shared counters in a single-account local demo, never other readers.
  if(accounts.total===1) keys.push('search:global:day','search:global:minute');
  await client.query('DELETE FROM ai_usage_buckets WHERE key=ANY($1::text[])',[keys]);
  await client.query('COMMIT');
  const quota=await readSearchQuota(client,reader.id,Number(env.AI_READER_DAILY_LIMIT||10),Number(env.AI_GLOBAL_DAILY_LIMIT||50));
  console.log(JSON.stringify({remaining:quota.remaining,limit:quota.limit,sharedCountersReset:accounts.total===1}));
} catch {
  if(client) await client.query('ROLLBACK').catch(()=>{});
  console.error('Local reset could not complete. Check local configuration and ensure no searches are in flight.');
  process.exitCode=1;
} finally {if(client) await client.end();}
