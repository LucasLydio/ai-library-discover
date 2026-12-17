const origin=new URL(process.argv[2]);
if(origin.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('HTTPS required');
const request=async(path,options={})=>{
  const response=await fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(15000),...options});
  return response;
};
for(const path of ['/health','/ready','/api/books','/']){
  const response=await request(path);
  if(!response.ok)throw Error(`Release smoke failed: ${path} (${response.status})`);
  if(path==='/api/books'){
    const catalog=await response.json();
    if(!Array.isArray(catalog.books)||!Number.isInteger(catalog.total))throw Error('Invalid catalog response');
  }
}
const session=await request('/api/reader/session');
const identity=await session.json();
if(!session.ok||!identity.enabled||identity.authenticated)throw Error('Reader authentication is not configured');
for(const path of ['/api/admin/imports','/api/reader/search']){
  const response=await request(path,path.endsWith('/search')?{method:'POST',headers:{origin:process.env.PUBLIC_ORIGIN??origin.origin,'content-type':'application/json'},body:JSON.stringify({query:'Unauthorized smoke check'})}:{});
  if(response.status!==401)throw Error(`Anonymous access must be denied: ${path}`);
}
if((await request('/api/events')).status!==404)throw Error('Legacy API must be disabled');
console.log('Release smoke passed: SSR, database, catalog, enabled authentication and denied anonymous access.');
