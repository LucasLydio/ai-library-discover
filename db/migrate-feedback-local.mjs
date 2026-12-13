import {readFile} from 'node:fs/promises';
import pg from 'pg';
const client=new pg.Client({connectionString:'postgresql://library:library-local-only@127.0.0.1:5434/library',connectionTimeoutMillis:5000});
try {
  await client.connect();
  for(const file of ['006_recommendation_feedback.sql','feedback-permissions.sql']) {
    await client.query(await readFile(new URL(file,import.meta.url),'utf8'));
  }
  console.log('Local feedback migration and scoped runtime grants applied. Existing books, sessions and quotas preserved.');
}finally{await client.end();}
