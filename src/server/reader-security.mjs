import { scrypt, randomBytes, createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const hashToken = value => createHash('sha256').update(value).digest('hex');
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64, scryptOptions);
  return `${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [salt, hash] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(hash)) return false;
  const actual = await derive(password, salt, 64, scryptOptions);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}
export class LimitError extends Error {
  constructor(message, code = 'capacity', retryAfter = 60) { super(message); this.code = code; this.retryAfter = retryAfter; }
}

export async function readSearchQuota(pool, readerId, limit, globalLimit) {
  const { rows: [row] } = await pool.query(`SELECT extract(epoch FROM now())::bigint AS seconds,
    (SELECT jsonb_object_agg(key,used) FROM ai_usage_buckets WHERE key=ANY($1::text[]) AND expires_at>now()) AS usage`,
  [[`search:${readerId}:day`, 'search:global:day']]);
  const used = Number(row.usage?.[`search:${readerId}:day`] || 0);
  return { used, limit, remaining: Math.max(0, limit-used),
    resetsAt: new Date((Math.floor(Number(row.seconds)/86400)+1)*86400000).toISOString(),
    sharedAvailable: Number(row.usage?.['search:global:day'] || 0) < globalLimit };
}

// All instances use the same database transaction lock, not in-memory/IP counters.
export async function reserveUsage(pool, { operation, principal, buckets, concurrency = 2, perPrincipal = 1 }) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(713822)');
    const { rows: [clock] } = await c.query('SELECT extract(epoch FROM now())::bigint AS seconds');
    const now = Number(clock.seconds);
    await c.query('DELETE FROM ai_request_leases WHERE expires_at <= now()');
    await c.query('DELETE FROM ai_usage_buckets WHERE expires_at <= now()');
    const { rows: [active] } = await c.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE principal=$2)::int AS personal FROM ai_request_leases WHERE operation=$1`, [operation, principal]);
    if (active.total >= concurrency || active.personal >= perPrincipal) throw new LimitError('Too many requests; please try later');
    for (const bucket of buckets) {
      const start = Math.floor(now / bucket.seconds) * bucket.seconds;
      const result = await c.query(`INSERT INTO ai_usage_buckets(key,window_start,used,expires_at)
        VALUES($1,$2,1,to_timestamp($3)) ON CONFLICT(key,window_start) DO UPDATE SET used=ai_usage_buckets.used+1
        WHERE ai_usage_buckets.used < $4 RETURNING used`, [bucket.key, start, start + bucket.seconds, bucket.limit]);
      if (!result.rowCount) throw new LimitError('Usage allowance reached; please try later', bucket.seconds === 86400 ? 'daily_limit' : 'rate_limit', start + bucket.seconds - now);
    }
    const lease = randomUUID();
    await c.query("INSERT INTO ai_request_leases VALUES($1,$2,$3,now()+interval '60 seconds')", [lease, operation, principal]);
    await c.query('COMMIT');
    return lease;
  } catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { c.release(); }
}
export async function releaseUsage(pool, lease) {
  if (lease) await pool.query('DELETE FROM ai_request_leases WHERE id=$1', [lease]);
}
