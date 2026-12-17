import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {webRuntimeEnv} from '../../deploy/web-runtime-env.mjs';
import {registerCanonicalOrigin} from '../../src/server/canonical-origin.mjs';

const canonical='https://library-example-rj.a.run.app';
const alternate='https://library-123.southamerica-east1.run.app';

test('both Cloud Run URL formats are allowed, with one sign-in origin and separate candidate hosts',()=>{
  const env=webRuntimeEnv({status:{url:canonical},metadata:{annotations:{'run.googleapis.com/urls':JSON.stringify([alternate,canonical])}}},canonical);
  assert.deepEqual(new Set(env.NG_ALLOWED_HOSTS.split(',')),new Set([new URL(canonical).hostname,new URL(alternate).hostname,`candidate---${new URL(canonical).hostname}`,`candidate---${new URL(alternate).hostname}`]));
  assert.equal(env.CANONICAL_REDIRECT_HOSTS,new URL(alternate).hostname);
  assert.equal(env.PUBLIC_ORIGIN,canonical);
  assert.equal(webRuntimeEnv({uri:canonical,urls:[alternate,canonical]},canonical).NG_ALLOWED_HOSTS,env.NG_ALLOWED_HOSTS);
  assert.throws(()=>webRuntimeEnv({status:{url:canonical}},canonical),/inventory/);
  assert.throws(()=>webRuntimeEnv({urls:['https://attacker.example']},canonical),/advertised/);
});

test('alternate pages redirect safely; API, POST, canonical and candidate requests do not',async()=>{
  const app=express();
  registerCanonicalOrigin(app,webRuntimeEnv({urls:[alternate,canonical]},canonical));
  app.use((_req,res)=>res.json({ok:true}));
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  // Node fetch may replace a supplied Host header. Use an actual HTTP request
  // so the regression exercises the alias Host seen by Express in production.
  const request=(path,method,host)=>new Promise((resolve,reject)=>{
    const req=http.request(base+path,{method,headers:{host,connection:'close'}},res=>{
      res.resume();res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location}));
    });
    req.on('error',reject);req.end();
  });
  try{
    for(const method of ['GET','HEAD']){
      const response=await request('/admin/books?next=%2Fbooks',method,new URL(alternate).hostname);
      assert.equal(response.status,308);
      assert.equal(response.location,canonical+'/admin/books?next=%2Fbooks');
    }
    for(const [host,path,method] of [
      [new URL(alternate).hostname,'/api/reader/session','GET'],
      [new URL(alternate).hostname,'/api/reader/login','POST'],
      [new URL(canonical).hostname,'/','GET'],
      [`candidate---${new URL(canonical).hostname}`,'/','GET'],
      ['attacker.example','/','GET'],
    ]){
      const response=await request(path,method,host);
      assert.equal(response.status,200);
      assert.equal(response.location,undefined);
    }
    const response=await request('//attacker.example/path','GET',new URL(alternate).hostname);
    assert.equal(response.location,canonical+'//attacker.example/path');
  }finally{await new Promise(resolve=>server.close(resolve));}
});
