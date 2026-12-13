import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import pg from 'pg';
let client;
try {
  const env=parseEnv(await readFile(new URL('../.env.web',import.meta.url),'utf8'));
  const url=new URL(env.AUTH_DATABASE_URL);
  if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5434'||url.pathname!=='/library') throw Error('Local database required');
  client=new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000});
  await client.connect();
  const {rows}=await client.query(`SELECT f.book_slug,item->>'title' AS title,
    count(*) FILTER(WHERE f.verdict='helpful')::int AS helpful,
    count(*) FILTER(WHERE f.verdict='not_fit')::int AS not_fit
    FROM recommendation_feedback f JOIN reader_searches s ON s.id=f.search_id
    CROSS JOIN LATERAL jsonb_array_elements(s.result_snapshot) item
    WHERE s.expires_at>now() AND item->>'slug'=f.book_slug
    GROUP BY f.book_slug,item->>'title' ORDER BY count(*) DESC,item->>'title'`);
  console.log(JSON.stringify({books:rows,note:'Actual reader feedback only. No reader emails or search text exported.'},null,2));
}catch{console.error('Local feedback report unavailable; no credentials printed.');process.exitCode=1;}
finally{if(client) await client.end();}
