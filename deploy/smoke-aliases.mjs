import {readFile} from 'node:fs/promises';
const env=JSON.parse(await readFile(process.argv[2],'utf8'));
for(const host of env.CANONICAL_REDIRECT_HOSTS.split(',').filter(Boolean)){
  const response=await fetch(`https://${host}/`,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(response.status!==308||response.headers.get('location')!==env.PUBLIC_ORIGIN+'/')throw Error('Alternate service URL did not redirect to the canonical origin');
}
const response=await fetch(env.PUBLIC_ORIGIN+'/',{redirect:'error',signal:AbortSignal.timeout(15000)});
if(!response.ok)throw Error('Canonical page unavailable');
console.log('All advertised service URLs are usable; alternate page URLs redirect to the single sign-in origin.');
