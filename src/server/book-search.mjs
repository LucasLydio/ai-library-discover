import express from 'express';
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { createEmbeddingProvider } from '../../db/embedding-provider.mjs';
import { searchBooks, validateSearch, relevancePolicy } from '../../db/semantic-search.mjs';
import { verifyPassword, hashToken, reserveUsage, releaseUsage, readSearchQuota, LimitError } from './reader-security.mjs';
import { registerCatalogAdmin } from './catalog-admin.mjs';

export function registerBookSearch(app, env = process.env, injected = {}) {
  const enabled = env.ENABLE_AI_SEARCH === 'true';
  const adminEnabled = env.ENABLE_ADMIN_IMPORT === 'true';
  if (adminEnabled && !enabled) throw Error('Admin import requires reader authentication');
  if (!enabled) {
    app.get('/api/reader/session', (_req, res) => res.set('Cache-Control', 'no-store').json({ enabled: false }));
    return;
  }
  const origin = new URL(env.PUBLIC_ORIGIN);
  const secure = origin.protocol === 'https:';
  if (origin.origin !== env.PUBLIC_ORIGIN || (!secure && (env.K_SERVICE || origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname)))) throw Error('PUBLIC_ORIGIN must be HTTPS except local development');
  if (!env.AUTH_DATABASE_URL || !env.SEARCH_DATABASE_URL) throw Error('Separate authentication and search database credentials are required');
  const positive = (name, fallback) => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > 10000) throw Error(`Invalid ${name}`);
    return value;
  };
  const globalDaily = positive('AI_GLOBAL_DAILY_LIMIT', 50);
  const readerDaily = positive('AI_READER_DAILY_LIMIT', 10);
  const auth = injected.auth || new pg.Pool({ connectionString: env.AUTH_DATABASE_URL, max: 4, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  const catalog = injected.catalog || new pg.Pool({ connectionString: env.SEARCH_DATABASE_URL, max: 4, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  const provider = injected.provider || createEmbeddingProvider(env);
  if (!injected.auth) {
    const purge = () => auth.query('DELETE FROM reader_searches WHERE expires_at<=now()').catch(()=>console.warn('Feedback history cleanup unavailable'));
    void purge();
    const cleanup = setInterval(purge,60*60*1000);
    cleanup.unref();
  }
  const quota = readerId => readSearchQuota(auth, readerId, readerDaily, globalDaily);
  const cookieName = secure ? '__Host-library-session' : 'library-local-session';
  const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use((req, res, next) => {
    if (req.method !== 'GET' && (req.get('origin') !== origin.origin || !req.is('application/json'))) {
      res.status(403).json({ error: 'Request origin or content type rejected' }); return;
    }
    next();
  });
  router.use(express.json({ limit: '4kb' }));
  const session = async req => {
    const token = (req.get('cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const { rows } = await auth.query(`SELECT s.reader_id,s.csrf_token,a.email${adminEnabled ? ',a.is_admin' : ''} FROM reader_sessions s
      JOIN reader_accounts a ON a.id=s.reader_id WHERE s.token_hash=$1 AND s.expires_at>now() AND a.enabled`, [hashToken(token)]);
    return rows[0] ? { ...rows[0], tokenHash: hashToken(token) } : null;
  };
  registerCatalogAdmin(app,env,{session,auth,admin:injected.admin});
  router.get('/session', async (req, res) => {
    const current = await session(req);
    res.json({ enabled: true, authenticated: !!current, ...(current ? { email: current.email, isAdmin: !!current.is_admin, csrfToken: current.csrf_token, quota: await quota(current.reader_id) } : {}) });
  });
  router.post('/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || password.length < 1 || password.length > 256) {
      res.status(400).json({ error: 'Enter your email and password' }); return;
    }
    let lease;
    let response;
    let status = 200;
    try {
      lease = await reserveUsage(auth, { operation: 'login', principal: hashToken(email), buckets: [
        { key: 'login:global', seconds: 60, limit: 20 },
        { key: `login:${hashToken(email)}`, seconds: 900, limit: 5 },
      ] });
      const { rows: [reader] } = await auth.query(`SELECT id,password_hash,enabled${adminEnabled ? ',is_admin' : ''} FROM reader_accounts WHERE email=$1`, [email]);
      const valid = await verifyPassword(password, reader?.password_hash);
      if (!reader?.enabled || !valid) {
        status = 401;
        response = { error: 'Invalid email or password' };
      } else {
        const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
        const old = await session(req);
        if (old) await auth.query('DELETE FROM reader_sessions WHERE token_hash=$1', [old.tokenHash]);
        await auth.query('DELETE FROM reader_sessions WHERE expires_at<=now()');
        await auth.query(`INSERT INTO reader_sessions VALUES($1,$2,$3,now()+interval '8 hours')`, [hashToken(token), reader.id, csrf]);
        res.cookie(cookieName, token, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 });
        response = { authenticated: true, email, isAdmin: !!reader.is_admin, csrfToken: csrf, quota: await quota(reader.id) };
      }
    } finally { await releaseUsage(auth, lease); }
    res.status(status).json(response);
  });
  router.post('/logout', async (req, res) => {
    const current = await session(req);
    if (!current || req.get('x-csrf-token') !== current.csrf_token) { res.status(403).json({ error: 'Session verification failed' }); return; }
    await auth.query('DELETE FROM reader_sessions WHERE token_hash=$1', [current.tokenHash]);
    res.clearCookie(cookieName, cookieOptions).json({ authenticated: false });
  });
  router.post('/search', async (req, res) => {
    const current = await session(req);
    if (!current) { res.status(401).json({ error: 'Sign in to discover books' }); return; }
    req.readerId = current.reader_id;
    if (req.get('x-csrf-token') !== current.csrf_token) { res.status(403).json({ error: 'Session verification failed' }); return; }
    try { validateSearch(req.body?.query, 5); } catch { res.status(400).json({ error: 'Describe your book in 3-500 characters' }); return; }
    let lease;
    let response;
    try {
      const guardedProvider = { model: provider.model, embed: async input => {
        lease = await reserveUsage(auth, { operation: 'search', principal: current.reader_id, buckets: [
          { key: 'search:global:day', seconds: 86400, limit: globalDaily },
          { key: `search:${current.reader_id}:day`, seconds: 86400, limit: readerDaily },
          { key: 'search:global:minute', seconds: 60, limit: 10 },
          { key: `search:${current.reader_id}:minute`, seconds: 60, limit: 3 },
        ] });
        return provider.embed(input);
      } };
      const result = await searchBooks(catalog, guardedProvider, req.body.query);
      let searchId = null;
      if (result.books.length) {
        searchId = randomUUID();
        const snapshot=result.books.map((book,index)=>({slug:book.slug,title:book.title,rank:index+1,similarity:book.similarity}));
        await auth.query('DELETE FROM reader_searches WHERE expires_at<=now()');
        await auth.query(`INSERT INTO reader_searches(id,reader_id,query,model,policy_version,result_slugs,result_snapshot)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,[searchId,current.reader_id,req.body.query.trim(),provider.model,relevancePolicy.version,result.books.map(b=>b.slug),JSON.stringify(snapshot)]);
      }
      response = { ...result, searchId, quota: await quota(current.reader_id) };
    } finally { await releaseUsage(auth, lease); }
    res.json(response);
  });
  router.post('/feedback', async (req,res) => {
    const current=await session(req);
    if(!current) {res.status(401).json({error:'Sign in to rate recommendations'});return;}
    if(req.get('x-csrf-token')!==current.csrf_token) {res.status(403).json({error:'Session verification failed'});return;}
    const {searchId,bookSlug,verdict}=req.body??{};
    if(typeof searchId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(searchId)||
      typeof bookSlug!=='string'||bookSlug.length>100||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bookSlug)||!['helpful','not_fit'].includes(verdict)) {
      res.status(400).json({error:'Invalid feedback'});return;
    }
    let lease;
    let response;
    let status = 200;
    try {
      lease=await reserveUsage(auth,{operation:'feedback',principal:current.reader_id,concurrency:4,buckets:[
        {key:'feedback:global:minute',seconds:60,limit:120},
        {key:`feedback:${current.reader_id}:minute`,seconds:60,limit:20},
      ]});
      const saved=await auth.query(`INSERT INTO recommendation_feedback(search_id,book_slug,verdict)
        SELECT id,$3::text,$4::text FROM reader_searches WHERE id=$1 AND reader_id=$2 AND expires_at>now() AND $3::text=ANY(result_slugs)
        ON CONFLICT(search_id,book_slug) DO UPDATE SET verdict=EXCLUDED.verdict,updated_at=now()
        RETURNING verdict`,[searchId,current.reader_id,bookSlug,verdict]);
      if(!saved.rowCount){
        status = 404;
        response = {error:'Recommendation not found or no longer available for feedback'};
      } else {
        response = {saved:true,verdict:saved.rows[0].verdict};
      }
    }finally{await releaseUsage(auth,lease);}
    res.status(status).json(response);
  });
  router.use(async (error, req, res, _next) => {
    let currentQuota;
    if (req.readerId) { try { currentQuota = await quota(req.readerId); } catch { /* Fail closed if quota storage is unavailable. */ } }
    if (error instanceof LimitError) { res.set('Retry-After', String(error.retryAfter)).status(429).json({ error: error.message, code: error.code, retryAfter: error.retryAfter, quota: currentQuota }); return; }
    if (error.type === 'entity.too.large' || error instanceof SyntaxError) { res.status(400).json({ error: 'Invalid request body' }); return; }
    console.warn('Reader request unavailable');
    res.status(503).json({ error: 'Service temporarily unavailable; browse the catalog or try later', quota: currentQuota });
  });
  app.use('/api/reader', router);
}
