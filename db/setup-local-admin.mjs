// Explicit local-only provisioning. Does not reuse cloud URLs or reader accounts.
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { hashPassword } from '../src/server/reader-security.mjs';

const client=new pg.Client({connectionString:'postgresql://library:library-local-only@127.0.0.1:5434/library',connectionTimeoutMillis:5000});
try {
  const indexing=parseEnv(await readFile(new URL('../.env.indexing',import.meta.url),'utf8'));
  if(!indexing.INDEX_DATABASE_URL||!indexing.OPENAI_API_KEY)throw Error('Configure the local indexer first');
  const indexUrl=new URL(indexing.INDEX_DATABASE_URL);
  if(indexUrl.hostname!=='127.0.0.1'||indexUrl.port!=='5434'||indexUrl.pathname!=='/library'||indexUrl.username!=='library_indexing_job')throw Error('Expected local indexer identity');
  await client.connect();
  for(const file of ['005_reader_search.sql','006_recommendation_feedback.sql','007_catalog_admin.sql','indexer-permissions.sql','admin-permissions.sql'])await client.query(await readFile(new URL(file,import.meta.url),'utf8'));
  const role=await client.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='library_catalog_admin'");
  if(role.rows.some(r=>r.rolsuper||r.rolcreatedb||r.rolcreaterole))throw Error('Existing curator login is privileged');
  if(!role.rowCount)await client.query('CREATE ROLE library_catalog_admin LOGIN');
  const dbPassword=randomBytes(32).toString('hex');
  await client.query(`ALTER ROLE library_catalog_admin PASSWORD '${dbPassword}'`);
  await client.query('GRANT catalog_curator TO library_catalog_admin');
  const password=randomBytes(18).toString('base64url');
  const account=await client.query(`INSERT INTO reader_accounts(id,email,password_hash,is_admin) VALUES($1,'admin@example.test',$2,true)
    ON CONFLICT(email) DO NOTHING RETURNING id`,[randomUUID(),await hashPassword(password)]);
  if(account.rowCount)await writeFile(new URL('../.env.admin-reader',import.meta.url),`ADMIN_EMAIL=admin@example.test\nADMIN_PASSWORD=${password}\n`,{mode:0o600});
  await writeFile(new URL('../.env.admin',import.meta.url),`ENABLE_ADMIN_IMPORT=true\nCATALOG_ADMIN_DATABASE_URL=postgresql://library_catalog_admin:${dbPassword}@127.0.0.1:5434/library\n`,{mode:0o600});
  const worker={INDEX_DATABASE_URL:indexing.INDEX_DATABASE_URL,OPENAI_API_KEY:indexing.OPENAI_API_KEY,EMBEDDING_MODEL:indexing.EMBEDDING_MODEL||'text-embedding-3-small',INDEX_DAILY_LIMIT:'100'};
  await writeFile(new URL('../.env.worker',import.meta.url),Object.entries(worker).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join('\n')+'\n',{mode:0o600});
  console.log('Local admin and worker configured. Credentials are in ignored .env.admin-reader. No secrets displayed.');
} catch {console.error('Local admin setup failed. Check local indexing/web setup; no credentials displayed.');process.exitCode=1;}
finally{await client.end();}
