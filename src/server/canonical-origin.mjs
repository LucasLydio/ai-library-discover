// Keep a single cookie/CSRF origin while supporting both advertised Cloud Run URLs.
// Candidate revision hosts are deliberately not redirected, so smoke checks test
// the candidate itself rather than accidentally testing the current public revision.
export function registerCanonicalOrigin(app,env=process.env){
  const aliases=new Set((env.CANONICAL_REDIRECT_HOSTS??'').split(',').map(host=>host.trim().toLowerCase()).filter(Boolean));
  if(!aliases.size)return;
  const origin=new URL(env.PUBLIC_ORIGIN);
  if(origin.origin!==env.PUBLIC_ORIGIN||origin.protocol!=='https:')throw Error('Canonical redirects require a valid HTTPS origin');
  app.use((req,res,next)=>{
    if(['GET','HEAD'].includes(req.method)&&aliases.has(req.hostname.toLowerCase())&&req.hostname.toLowerCase()!==origin.hostname&&
      !req.path.startsWith('/api/')&&!['/api','/health','/ready'].includes(req.path)&&req.originalUrl.startsWith('/')){
      res.redirect(308,origin.origin+req.originalUrl);return;
    }
    next();
  });
}
