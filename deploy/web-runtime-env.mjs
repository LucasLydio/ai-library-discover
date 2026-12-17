import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export function webRuntimeEnv(service, publicOrigin) {
  const origin=new URL(publicOrigin);
  if(origin.protocol!=='https:'||origin.origin!==publicOrigin)throw Error('Invalid public origin');
  const advertised=service.urls??JSON.parse(service.metadata?.annotations?.['run.googleapis.com/urls']??'[]');
  if(!Array.isArray(advertised)||!advertised.length)throw Error('Cloud Run service URL inventory is missing');
  const hosts=new Set([origin.hostname]);
  for(const value of [...advertised,service.uri,service.status?.url].filter(Boolean)){
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!url.hostname.endsWith('.run.app'))throw Error('Invalid advertised Cloud Run URL');
    hosts.add(url.hostname);
  }
  return {
    BOOK_ONLY:'true',ENABLE_AI_SEARCH:'true',ENABLE_ADMIN_IMPORT:'true',PUBLIC_ORIGIN:origin.origin,
    NG_ALLOWED_HOSTS:[...hosts,...[...hosts].filter(host=>host.endsWith('.run.app')).map(host=>`candidate---${host}`)].join(','),
    CANONICAL_REDIRECT_HOSTS:[...hosts].filter(host=>host!==origin.hostname).join(','),
    AI_GLOBAL_DAILY_LIMIT:'50',AI_READER_DAILY_LIMIT:'10',
  };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const service=JSON.parse(await readFile(process.argv[2],'utf8'));
  await writeFile(process.argv[3],JSON.stringify(webRuntimeEnv(service,process.env.PUBLIC_ORIGIN)));
}
