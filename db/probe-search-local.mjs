import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { loadLocalIndexingEnv } from './local-indexing-env.mjs';
import { createEmbeddingProvider } from './embedding-provider.mjs';
import { searchBooks } from './semantic-search.mjs';

await loadLocalIndexingEnv();
const url = new URL(process.env.SEARCH_DATABASE_URL);
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.port!=='5434') throw Error('Local library required');
const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis:5000 });
let cache = {};
try { cache = JSON.parse(await readFile('tmp/search-probe-embeddings.json','utf8')); } catch(error) { if(error.code!=='ENOENT') throw error; }
const real = createEmbeddingProvider();
let paidCalls = 0;
const provider = { model:real.model, embed:async input => {
  const key = createHash('sha256').update(`${real.model}:${input}`).digest('hex');
  if (!cache[key]) {
    cache[key] = await real.embed(input); paidCalls++;
    await writeFile('tmp/search-probe-embeddings.json',JSON.stringify(cache));
  }
  return cache[key];
} };
await client.connect();
try {
  const probes=JSON.parse(await readFile('data/search-probes.json','utf8'));
  const books=new Map((await client.query('SELECT slug,source_id FROM books')).rows.map(b=>[b.slug,b.source_id]));
  const report=[];
  for(const probe of probes) {
    const result=await searchBooks(client,provider,probe.query,5);
    const matches=result.books.map(book=>({title:book.title,sourceId:books.get(book.slug),similarity:Number(book.similarity.toFixed(4)),expected:probe.expectedIds.includes(books.get(book.slug))}));
    report.push({...probe,status:result.status,coverage:result.coverage,matches});
    console.log(JSON.stringify({id:probe.id,top:matches.slice(0,6)}));
  }
  await mkdir('tmp',{recursive:true});
  await writeFile('tmp/search-probes-latest.json',JSON.stringify({model:provider.model,paidCalls,results:report},null,2));
  console.log(JSON.stringify({queries:probes.length,newEmbeddingCalls:paidCalls}));
} finally { await client.end(); }
