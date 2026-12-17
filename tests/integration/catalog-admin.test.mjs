import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import express from 'express';
import {registerBookSearch} from '../../src/server/book-search.mjs';
import {hashToken} from '../../src/server/reader-security.mjs';
import {processImportJob} from '../../db/catalog-worker.mjs';

test('admin import: authorization, validation, atomic queue, restricted worker, recovery and cost bounds',
  {skip:!process.env.INDEX_TEST_DATABASE_URL},async t=>{
  const connectionString=process.env.INDEX_TEST_DATABASE_URL;
  const owner=new pg.Client({connectionString});
  const suffix=randomUUID().replaceAll('-','');
  const schema=`admin_test_${suffix}`;
  const curator=`curator_${suffix}`,indexer=`indexer_${suffix}`,authRole=`auth_${suffix}`;
  let pool,adminPool,authPool,worker,server;
  await owner.connect();
  try {
    await owner.query('CREATE EXTENSION IF NOT EXISTS vector');
    await owner.query(`CREATE SCHEMA ${schema}`);
    await owner.query(`SET search_path TO ${schema},public`);
    for(const name of ['003_books.sql','004_embeddings.sql','005_reader_search.sql','006_recommendation_feedback.sql','007_catalog_admin.sql'])
      await owner.query(await readFile(new URL(`../../db/${name}`,import.meta.url),'utf8'));
    await owner.query(`CREATE ROLE ${indexer} NOLOGIN`);
    for(const name of ['indexer-permissions.sql','admin-permissions.sql']) {
      const sql=(await readFile(new URL(`../../db/${name}`,import.meta.url),'utf8')).replaceAll('book_indexer',indexer).replaceAll('catalog_curator',curator).replaceAll('SCHEMA public',`SCHEMA ${schema}`);
      await owner.query(sql);
    }
    await owner.query(`CREATE ROLE ${authRole} NOLOGIN`);
    await owner.query(`GRANT USAGE ON SCHEMA ${schema} TO ${authRole}`);
    await owner.query(`GRANT SELECT ON reader_accounts TO ${authRole}`);
    await owner.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON reader_sessions,ai_usage_buckets,ai_request_leases,reader_searches,recommendation_feedback TO ${authRole}`);
    const config={connectionString,options:`-c search_path=${schema},public`};
    pool=new pg.Pool(config);
    adminPool=new pg.Pool({...config,options:`${config.options} -c role=${curator}`});
    authPool=new pg.Pool({...config,options:`${config.options} -c role=${authRole}`});
    worker=new pg.Client({...config,options:`${config.options} -c role=${indexer}`});
    await worker.connect();
    const administrator=randomUUID(),reader=randomUUID();
    for(const [id,email,isAdmin] of [[administrator,'admin@example.test',true],[reader,'reader@example.test',false]])
      await owner.query('INSERT INTO reader_accounts(id,email,password_hash,is_admin) VALUES($1,$2,$3,$4)',[id,email,'unused fixture',isAdmin]);
    const csrf=randomBytes(32).toString('hex');
    const adminToken=randomBytes(32).toString('hex'),readerToken=randomBytes(32).toString('hex');
    for(const [id,token] of [[administrator,adminToken],[reader,readerToken]])
      await owner.query("INSERT INTO reader_sessions VALUES($1,$2,$3,now()+interval '1 hour')",[hashToken(token),id,csrf]);
    let calls=0,fail=false;
    const provider={model:'test-model',embed:async()=>{calls++;if(fail)throw Error('PRIVATE provider detail');return Array(1536).fill(.1);}};
    const app=express();
    const env={ENABLE_AI_SEARCH:'true',ENABLE_ADMIN_IMPORT:'true',PUBLIC_ORIGIN:'http://localhost:8088',AUTH_DATABASE_URL:'test',SEARCH_DATABASE_URL:'test'};
    registerBookSearch(app,env,{auth:authPool,catalog:pool,admin:adminPool,provider});
    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}`;
    const headers={cookie:`library-local-session=${adminToken}`,'x-csrf-token':csrf};
    const post=(path,body,extra=headers)=>fetch(base+'/api/admin'+path,{method:'POST',headers:{origin:env.PUBLIC_ORIGIN,'content-type':'application/json',...extra},body:JSON.stringify(body)});
    const csv='title,author,description\nFirst,Writer,Learn databases\nSecond,Writer,Learn SQL';
    const upload={csv,source:'Test catalog',requestKey:randomUUID()};
    t.beforeEach(async()=>{await owner.query('DELETE FROM ai_usage_buckets');});
    await t.test('reader and anonymous requests cannot preview, enqueue, list or retry',async()=>{
      assert.equal((await post('/preview',upload,{})).status,401);
      for(const path of ['/preview','/imports',`/imports/${randomUUID()}/retry`])assert.equal((await post(path,upload,{...headers,cookie:`library-local-session=${readerToken}`})).status,403);
      assert.equal((await fetch(base+'/api/admin/imports',{headers:{cookie:`library-local-session=${readerToken}`}})).status,403);
      assert.equal((await post('/preview',upload,{...headers,origin:'https://attacker.test'})).status,403);
      assert.equal((await post('/preview',upload,{cookie:headers.cookie})).status,403);
      assert.equal(calls,0);
      const identity=await fetch(base+'/api/reader/session',{headers});
      assert.equal((await identity.json()).isAdmin,true);
    });
    await t.test('preview and validation make no writes or paid calls',async()=>{
      assert.equal((await post('/preview',{...upload,csv:'bad'})).status,400);
      assert.equal((await post('/preview',{...upload,csv:'x'.repeat(1024*1024+1)})).status,400);
      assert.equal((await post('/preview',{...upload,csv:'x'.repeat(2*1024*1024+1)})).status,413);
      const result=await post('/preview',upload);assert.equal(result.status,200);
      assert.equal((await result.json()).total,2);
      assert.equal((await owner.query('SELECT * FROM books')).rowCount,0);assert.equal(calls,0);
    });
    let jobId;
    await t.test('commit is idempotent and indexing is confined to queued records',async()=>{
      const result=await post('/imports',upload);assert.equal(result.status,202);jobId=(await result.json()).id;
      await new Promise(resolve=>setTimeout(resolve,30));
      const duplicate=await post('/imports',upload);assert.equal(duplicate.status,202);assert.equal((await duplicate.json()).id,jobId);
      assert.equal((await post('/imports',{...upload,csv:'title,author,description\nOther,Writer,Other'})).status,409);
      await owner.query("INSERT INTO books(slug,import_key,source_name,title,author,description) VALUES('outside','outside','Other','Outside','Writer','Must not index')");
      const preview=await post('/preview',upload);assert.equal((await preview.json()).duplicates,2);
      assert.equal(calls,0);
      const resultJob=await processImportJob(worker,provider,1);assert.equal(resultJob.state,'failed');assert.equal(calls,1);
      assert.equal((await owner.query('SELECT error_code FROM catalog_import_jobs WHERE id=$1',[jobId])).rows[0].error_code,'index_daily_limit');
      assert.equal((await owner.query("SELECT indexing_status FROM books WHERE slug='outside'")).rows[0].indexing_status,'pending');
    });
    await t.test('explicit retry skips ready records, preserves daily reservation, and completes',async()=>{
      assert.equal((await post(`/imports/${jobId}/retry`,{})).status,202);
      assert.equal((await processImportJob(worker,provider,2)).state,'completed');assert.equal(calls,2);
      assert.equal((await post(`/imports/${jobId}/retry`,{})).status,409);
      assert.equal((await owner.query('SELECT used FROM catalog_index_usage')).rows[0].used,2);
      assert.equal((await owner.query("SELECT * FROM ai_usage_buckets WHERE key LIKE 'search:%'")).rowCount,0);
      await assert.rejects(adminPool.query('UPDATE reader_accounts SET is_admin=true'),/permission denied/);
      await assert.rejects(adminPool.query('SELECT * FROM book_embeddings'),/permission denied/);
      await assert.rejects(worker.query("UPDATE books SET title='tampered'"),/permission denied/);
    });
    await t.test('injection payload remains text; provider failures are sanitized and charged',async()=>{
      const title="'; DROP TABLE books; -- <script>alert(1)</script>";
      const result=await post('/imports',{csv:`title,author,description\n${title},Writer,Safe text`,source:'Hostile metadata',requestKey:randomUUID()});
      assert.equal(result.status,202);
      const id=(await result.json()).id;
      fail=true;
      assert.equal((await processImportJob(worker,provider,10)).state,'failed');
      assert.equal((await owner.query('SELECT title FROM books WHERE title=$1',[title])).rows[0].title,title);
      const status=await fetch(base+'/api/admin/imports',{headers});
      const body=await status.text();assert.ok(!body.includes('PRIVATE'));assert.ok(body.includes('indexing_failed'));
      assert.equal((await owner.query('SELECT used FROM catalog_index_usage')).rows[0].used,3);
      await owner.query("UPDATE catalog_import_jobs SET attempts=3 WHERE id=$1",[id]);
      assert.equal((await post(`/imports/${id}/retry`,{})).status,409);
      fail=false;
    });
    await t.test('a later execution resumes an interrupted running job',async()=>{
      const result=await post('/imports',{csv:'title,author,description\nRecovered,Writer,Resume me',source:'Recovery',requestKey:randomUUID()});
      // Admin rate limits are deliberate: reset test counters between scenarios.
      if(result.status===429){await owner.query('DELETE FROM ai_usage_buckets');}
      const retry=result.status===429 ? await post('/imports',{csv:'title,author,description\nRecovered,Writer,Resume me',source:'Recovery',requestKey:randomUUID()}) : result;
      assert.equal(retry.status,202);const id=(await retry.json()).id;
      await owner.query("UPDATE catalog_import_jobs SET state='running',attempts=1 WHERE id=$1",[id]);
      assert.equal((await processImportJob(worker,provider,10)).state,'completed');
      assert.equal((await owner.query('SELECT attempts FROM catalog_import_jobs WHERE id=$1',[id])).rows[0].attempts,1);
    });
    await t.test('queue admission failure rolls back both books and the job',async()=>{
      await owner.query(`INSERT INTO catalog_import_jobs(id,created_by,request_key,payload_hash,source_name)
        SELECT gen_random_uuid(),$1,gen_random_uuid(),repeat('0',64),'Synthetic queued job' FROM generate_series(1,5)`,[administrator]);
      const before=await owner.query('SELECT count(*)::int AS total FROM catalog_import_jobs');
      const result=await post('/imports',{csv:'title,author,description\nQueue overflow,Writer,Must roll back',source:'Queue overflow',requestKey:randomUUID()});
      assert.equal(result.status,429);
      assert.equal((await owner.query('SELECT count(*)::int AS total FROM catalog_import_jobs')).rows[0].total,before.rows[0].total);
      assert.equal((await owner.query("SELECT * FROM books WHERE source_name='Queue overflow'")).rowCount,0);
      await owner.query("DELETE FROM catalog_import_jobs WHERE source_name='Synthetic queued job'");
    });
    await t.test('overlapping workers cannot process the same job',async()=>{
      await owner.query('SELECT pg_advisory_lock(713824)');
      try{assert.equal((await processImportJob(worker,provider,10)).state,'busy');}
      finally{await owner.query('SELECT pg_advisory_unlock(713824)');}
    });
    await t.test('admin rate limits are shared and disabled accounts lose access',async()=>{
      await owner.query('DELETE FROM ai_usage_buckets');
      for(let i=0;i<10;i++)assert.equal((await post('/preview',upload)).status,200);
      assert.equal((await post('/preview',upload,{...headers,'x-forwarded-for':'203.0.113.10'})).status,429);
      await owner.query('UPDATE reader_accounts SET enabled=false WHERE id=$1',[administrator]);
      assert.equal((await post('/imports',upload)).status,401);
    });
  } finally {
    await new Promise(resolve=>server?server.close(resolve):resolve());
    await Promise.all([pool?.end(),adminPool?.end(),authPool?.end(),worker?.end()]);
    await owner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    for(const role of [curator,indexer,authRole])await owner.query(`DROP ROLE IF EXISTS ${role}`);
    await owner.end();
  }
});
