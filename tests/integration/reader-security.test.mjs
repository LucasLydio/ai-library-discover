import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import express from 'express';
import { registerBookSearch } from '../../src/server/book-search.mjs';
import { hashPassword, reserveUsage, releaseUsage, LimitError } from '../../src/server/reader-security.mjs';

test('protected search: sessions, CSRF, shared quotas, concurrency, failure and rotation-resistant login limits',
  { skip: !process.env.INDEX_TEST_DATABASE_URL }, async () => {
    const admin = new pg.Client({ connectionString: process.env.INDEX_TEST_DATABASE_URL });
    const schema = `reader_test_${randomUUID().replaceAll('-', '')}`;
    let pool, server;
    await admin.connect();
    try {
      await admin.query('CREATE EXTENSION IF NOT EXISTS vector');
      await admin.query(`CREATE SCHEMA ${schema}`);
      await admin.query(`SET search_path TO ${schema},public`);
      for (const file of ['003_books.sql','004_embeddings.sql','005_reader_search.sql','006_recommendation_feedback.sql']) {
        await admin.query(await readFile(new URL(`../../db/${file}`, import.meta.url), 'utf8'));
      }
      pool = new pg.Pool({ connectionString: process.env.INDEX_TEST_DATABASE_URL, max: 8, options: `-c search_path=${schema},public` });
      const password = 'Synthetic-password-for-tests-only';
      const digest = await hashPassword(password);
      const reader = randomUUID(), second = randomUUID();
      for (const [id, email] of [[reader,'reader@example.test'],[second,'second@example.test']]) {
        await admin.query('INSERT INTO reader_accounts(id,email,password_hash) VALUES($1,$2,$3)', [id,email,digest]);
      }
      const { rows: [book] } = await admin.query(`INSERT INTO books(slug,import_key,source_name,title,author,description,indexing_status)
        VALUES('fixture','fixture','Test only','Fixture','Test','Synthetic fixture','ready') RETURNING id`);
      await admin.query('INSERT INTO book_embeddings(book_id,embedding,model,content_hash) VALUES($1,$2,$3,$4)', [book.id,JSON.stringify(Array(1536).fill(0.1)),'test-model','0'.repeat(64)]);
      let calls = 0, fail = false;
      const provider = { model: 'test-model', embed: async () => { calls++; if (fail) throw Error('private provider response'); return Array(1536).fill(0.1); } };
      const auth = {
        connect: () => pool.connect(),
        query: async (text, values) => {
          // Expose the response/cleanup race even when the local database is fast.
          if (text === 'DELETE FROM ai_request_leases WHERE id=$1') {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          return pool.query(text, values);
        },
      };
      const app = express();
      registerBookSearch(app, { ENABLE_AI_SEARCH: 'true', PUBLIC_ORIGIN: 'http://localhost:8088', AUTH_DATABASE_URL: 'test', SEARCH_DATABASE_URL: 'test', AI_GLOBAL_DAILY_LIMIT: '2', AI_READER_DAILY_LIMIT: '2' }, { auth, catalog: pool, provider });
      server = app.listen(0, '127.0.0.1');
      await new Promise(resolve => server.once('listening', resolve));
      const url = `http://127.0.0.1:${server.address().port}/api/reader`;
      const request = (path, body, headers = {}) => fetch(url+path, { method: 'POST', headers: { origin: 'http://localhost:8088', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
      assert.equal((await request('/search',{query:'Find books'})).status,401);
      assert.equal((await request('/feedback',{searchId:randomUUID(),bookSlug:'fixture',verdict:'helpful'})).status,401);
      assert.equal((await request('/login',{email:'reader@example.test',password},{origin:'https://attacker.test'})).status,403);
      const login = await request('/login',{email:'reader@example.test',password});
      assert.equal(login.status,200);
      assert.equal((await admin.query('SELECT * FROM ai_request_leases')).rowCount,0,
        'Successful login releases capacity before responding');
      const cookie = login.headers.get('set-cookie').split(';')[0];
      assert.match(login.headers.get('set-cookie'),/HttpOnly/);
      assert.match(login.headers.get('set-cookie'),/SameSite=Strict/);
      const identity = await login.json();
      assert.equal(identity.quota.remaining,2);
      assert.equal(identity.quota.used,0);
      assert.equal(identity.quota.limit,2);
      assert.ok(new Date(identity.quota.resetsAt)>new Date());
      const headers = { cookie, 'x-csrf-token': identity.csrfToken };
      assert.equal((await request('/search',{query:'Find books'},{cookie})).status,403);
      assert.equal((await request('/search',{query:'x'},headers)).status,400);
      assert.equal(calls,0);
      let firstSearchId;
      for (let i=0;i<2;i++) {
        const response = await request('/search',{query:'Find books'},headers);
        assert.equal(response.status,200);
        const body = await response.json();
        assert.equal(body.books[0].slug,'fixture');
        assert.equal(body.quota.used,i+1);
        assert.equal(body.quota.remaining,1-i);
        assert.match(body.searchId,/^[a-f0-9-]{36}$/);
        assert.equal((await admin.query("SELECT * FROM ai_request_leases WHERE operation='search'")).rowCount,0,
          'Successful search releases capacity before the client receives its response');
        if(!i) firstSearchId=body.searchId;
      }
      const depleted = await request('/search',{query:'Find books'}, {...headers,'x-forwarded-for':'203.0.113.2'});
      assert.equal(depleted.status,429);
      const depletedBody = await depleted.json();
      assert.equal(depletedBody.quota.remaining,0);
      assert.equal(depletedBody.code,'daily_limit');
      assert.ok(depletedBody.retryAfter>0);
      const other = await request('/login',{email:'second@example.test',password});
      const otherIdentity = await other.json();
      assert.equal(otherIdentity.quota.remaining,2);
      assert.equal(otherIdentity.quota.sharedAvailable,false);
      assert.equal((await request('/search',{query:'Find books'},{cookie:other.headers.get('set-cookie').split(';')[0],'x-csrf-token':otherIdentity.csrfToken})).status,429);
      assert.equal(calls,2,'Global allowance protects all accounts and IP addresses');
      const votes={searchId:firstSearchId,bookSlug:'fixture',verdict:'helpful'};
      const dailyBefore=(await admin.query("SELECT key,used FROM ai_usage_buckets WHERE key LIKE 'search:%:day' ORDER BY key")).rows;
      assert.equal((await request('/feedback',votes,{cookie})).status,403);
      assert.equal((await request('/feedback',votes,{...headers,origin:'https://attacker.test'})).status,403);
      assert.equal((await request('/feedback',{...votes,verdict:'arbitrary'},headers)).status,400);
      assert.equal((await request('/feedback',{...votes,bookSlug:'not-recommended'},headers)).status,404);
      assert.equal((await request('/feedback',{...votes,searchId:randomUUID()},headers)).status,404);
      const otherHeaders={cookie:other.headers.get('set-cookie').split(';')[0],'x-csrf-token':otherIdentity.csrfToken};
      assert.equal((await request('/feedback',votes,otherHeaders)).status,404,'Cannot rate another reader\'s search');
      const recorded=await request('/feedback',{...votes,query:'forged query',readerId:second},headers);
      assert.equal(recorded.status,200,'Feedback still works when AI allowance is exhausted');
      assert.deepEqual(await recorded.json(),{saved:true,verdict:'helpful'});
      assert.equal((await request('/feedback',votes,headers)).status,200);
      assert.equal((await request('/feedback',{...votes,verdict:'not_fit'},headers)).status,200);
      assert.equal((await admin.query('SELECT * FROM ai_request_leases')).rowCount,0,
        'Feedback releases capacity before responding');
      const {rows:feedback}=await admin.query(`SELECT f.verdict,s.query,s.reader_id,s.result_snapshot,s.model,s.policy_version
        FROM recommendation_feedback f JOIN reader_searches s ON s.id=f.search_id`);
      assert.equal(feedback.length,1,'Repeat feedback updates one vote, not duplicate rows');
      assert.equal(feedback[0].verdict,'not_fit');
      assert.equal(feedback[0].query,'Find books','Query comes from server-side search, not client feedback body');
      assert.equal(feedback[0].reader_id,reader);
      assert.equal(feedback[0].result_snapshot[0].slug,'fixture');
      assert.equal(feedback[0].model,'test-model');
      assert.equal(feedback[0].policy_version,1);
      assert.deepEqual((await admin.query("SELECT key,used FROM ai_usage_buckets WHERE key LIKE 'search:%:day' ORDER BY key")).rows,dailyBefore);
      assert.equal(calls,2,'Feedback never calls the model');
      await admin.query("UPDATE reader_searches SET expires_at=now()-interval '1 second' WHERE id=$1",[firstSearchId]);
      assert.equal((await request('/feedback',votes,headers)).status,404);
      await admin.query('DELETE FROM reader_searches WHERE expires_at<=now()');
      assert.equal((await admin.query('SELECT * FROM recommendation_feedback')).rowCount,0,'Retention deletion cascades to votes');
      await admin.query('DELETE FROM ai_usage_buckets');
      fail = true;
      const failed = await request('/search',{query:'Find books'},headers);
      assert.equal(failed.status,503);
      const failedBody = await failed.json();
      assert.ok(!JSON.stringify(failedBody).includes('private provider response'));
      assert.equal(failedBody.quota.used,1);
      assert.equal((await admin.query('SELECT * FROM ai_request_leases')).rowCount,0);
      assert.equal((await admin.query("SELECT used FROM ai_usage_buckets WHERE key='search:global:day'")).rows[0].used,1,'Failed provider calls are not refunded');
      const attempts = await Promise.all(Array.from({length:20},(_,i) => reserveUsage(pool,{operation:'stress',principal:`account-${i}`,buckets:[{key:'stress:global',limit:3,seconds:86400}],concurrency:30}).catch(e => { assert.ok(e instanceof LimitError); return null; })));
      assert.equal(attempts.filter(Boolean).length,3,'Atomic quota cannot be overspent by concurrent requests');
      await Promise.all(attempts.filter(Boolean).map(lease=>releaseUsage(pool,lease)));
      const held = await reserveUsage(pool,{operation:'lease-test',principal:'reader',buckets:[],concurrency:1});
      await assert.rejects(reserveUsage(pool,{operation:'lease-test',principal:'other',buckets:[],concurrency:1}),LimitError);
      await releaseUsage(pool,held);
      for(let i=0;i<5;i++) {
        assert.equal((await request('/login',{email:'unknown@example.test',password},{'x-forwarded-for':`203.0.113.${i}`})).status,401);
        assert.equal((await admin.query("SELECT * FROM ai_request_leases WHERE operation='login'")).rowCount,0,
          'Rejected login releases capacity before responding');
      }
      assert.equal((await request('/login',{email:'unknown@example.test',password},{'x-forwarded-for':'198.51.100.2'})).status,429);
      assert.equal((await request('/logout',{},headers)).status,200);
      assert.equal((await request('/search',{query:'Find books'},headers)).status,401);
      const otherCookie = other.headers.get('set-cookie').split(';')[0];
      await admin.query("UPDATE reader_sessions SET expires_at=now()-interval '1 second'");
      const expired = await fetch(url+'/session', {headers:{cookie:otherCookie}});
      assert.equal((await expired.json()).authenticated,false);
    } finally {
      if(server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      if(pool) await pool.end();
      await admin.query('ROLLBACK');
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
  });

test('AI web feature defaults off and rejects insecure cloud origins', () => {
  assert.doesNotThrow(() => registerBookSearch(express(), {}));
  assert.throws(() => registerBookSearch(express(), {ENABLE_AI_SEARCH:'true',PUBLIC_ORIGIN:'http://example.test'}),/HTTPS/);
  assert.throws(() => registerBookSearch(express(), {ENABLE_AI_SEARCH:'true',PUBLIC_ORIGIN:'http://localhost:8088',K_SERVICE:'cloud'}),/HTTPS/);
});
