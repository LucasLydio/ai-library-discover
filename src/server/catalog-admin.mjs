import express from 'express';
import pg from 'pg';
import { validateUpload, previewImport, enqueueImport, ImportError, uuidPattern } from '../../db/catalog-import.mjs';
import { reserveUsage, releaseUsage, LimitError } from './reader-security.mjs';

export function registerCatalogAdmin(app, env, { session, auth, admin: injectedAdmin }) {
  if (env.ENABLE_ADMIN_IMPORT !== 'true') return;
  if (!env.CATALOG_ADMIN_DATABASE_URL && !injectedAdmin) throw Error('CATALOG_ADMIN_DATABASE_URL is required');
  const pool = injectedAdmin || new pg.Pool({ connectionString: env.CATALOG_ADMIN_DATABASE_URL, max: 3, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  const router = express.Router();
  router.use(async (req,res,next) => {
    res.set('Cache-Control','no-store');
    const current = await session(req);
    if (!current) return res.status(401).json({error:'Sign in to manage books'});
    if (!current.is_admin) return res.status(403).json({error:'Administrator access required'});
    if (req.method !== 'GET' && (req.get('origin') !== env.PUBLIC_ORIGIN || !req.is('application/json') || req.get('x-csrf-token') !== current.csrf_token)) {
      return res.status(403).json({error:'Session or request verification failed'});
    }
    req.adminReader = current.reader_id;
    next();
  });
  // Authenticate before buffering a potentially large upload. No multipart files are stored.
  router.use(express.json({limit:'2mb'}));
  const bounded = handler => async (req,res) => {
    let lease;
    let response;
    try {
      lease = await reserveUsage(auth,{operation:'catalog-admin',principal:req.adminReader,buckets:[
        {key:'catalog-admin:global:minute',seconds:60,limit:20},
        {key:`catalog-admin:${req.adminReader}:minute`,seconds:60,limit:10},
      ]});
      response = await handler(req);
    } finally { await releaseUsage(auth,lease); }
    res.status(response.status ?? 200).json(response.body);
  };
  router.post('/preview',bounded(async req => {
    const books = validateUpload(req.body?.csv,req.body?.source);
    return {body:await previewImport(pool,books)};
  }));
  router.post('/imports',bounded(async req => {
    const books = validateUpload(req.body?.csv,req.body?.source);
    if (!uuidPattern.test(req.body?.requestKey ?? '')) throw new ImportError('A valid request ID is required');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(713825)');
      const result = await enqueueImport(client,books,req.adminReader,req.body.requestKey);
      await client.query('COMMIT');
      return {status:202,body:result};
    } catch(error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }));
  router.get('/imports',async (_req,res) => {
    const result = await pool.query(`SELECT j.id,j.source_name AS source,j.state,j.inserted,j.skipped,j.attempts,j.error_code AS "errorCode",j.created_at AS "createdAt",
      count(b.id) FILTER(WHERE b.indexing_status='ready')::int AS ready,
      count(b.id) FILTER(WHERE b.indexing_status='failed')::int AS failed
      FROM catalog_import_jobs j LEFT JOIN catalog_import_items i ON i.job_id=j.id LEFT JOIN books b ON b.id=i.book_id
      GROUP BY j.id ORDER BY j.created_at DESC LIMIT 20`);
    res.json({jobs:result.rows});
  });
  router.post('/imports/:id/retry',bounded(async req => {
    if (!uuidPattern.test(req.params.id)) throw new ImportError('Invalid job ID');
    const result = await pool.query(`UPDATE catalog_import_jobs SET state='queued',error_code=NULL,updated_at=now()
      WHERE id=$1 AND state='failed' AND attempts<3 RETURNING id`,[req.params.id]);
    if (!result.rowCount) throw new ImportError('Job is not retryable; maximum three attempts',409);
    return {status:202,body:{id:req.params.id}};
  }));
  router.use((error,_req,res,_next) => {
    if (error instanceof LimitError) return res.set('Retry-After',String(error.retryAfter)).status(429).json({error:error.message});
    if (error instanceof ImportError) return res.status(error.status).json({error:error.message});
    if (error.type === 'entity.too.large') return res.status(413).json({error:'Upload is too large'});
    if (error instanceof SyntaxError) return res.status(400).json({error:'Invalid JSON'});
    console.warn('Catalog administration unavailable');
    res.status(503).json({error:'Catalog administration temporarily unavailable'});
  });
  app.use('/api/admin',router);
}
