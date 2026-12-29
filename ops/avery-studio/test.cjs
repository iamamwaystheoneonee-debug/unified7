'use strict';
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {createStudio} = require('./server.cjs');

async function check() {
  const built = process.argv.includes('--built');
  const root = built ? path.join(__dirname, 'studio') : fs.mkdtempSync(path.join(__dirname,'fixture-'));
  if (!built) {
    const samples = {
      'u7.html':fs.readFileSync(path.join(__dirname,'public/u7.html')),
      'u7.js':fs.readFileSync(path.join(__dirname,'public/u7.js')),
      'index.html':'<script type="module" src="/assets/demo.js"></script><link href="/assets/demo.css">',
      'assets/demo.js':'console.log(1)', 'assets/demo.css':'body{}',
      'src/assets/images/demo.jpg':'fixture', 'assets/demo.js.map':'private',
      'private.js':'private', 'assets/.hidden.js':'private'
    };
    for (const [name,content] of Object.entries(samples)) {
      const file = path.join(root,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,content,{flag:'wx'});
    }
  }
  const server = createStudio(root);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  function request(route,status,method='GET') {
    return new Promise((resolve,reject)=>{
      http.get({hostname:'127.0.0.1',port:server.address().port,path:route,method}, res=>{
        const chunks=[];
        res.on('data',chunk=>chunks.push(chunk));
        res.on('end',()=>{
          if (res.statusCode !== status) return reject(new Error(route+' returned '+res.statusCode));
          resolve({headers:res.headers,body:Buffer.concat(chunks).toString()});
        });
      }).on('error',reject);
    });
  }
  try {
    const page = await request('/u7',200);
    assert.match(page.headers['content-security-policy'], /connect-src 'none'/);
    assert.match(page.body,/u7-vault.json/);
    assert.match((await request('/u7.js',200)).body,/encrypted_vaults/);
    await request('/u7',405,'POST');
    const home = await request('/',200);
    assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.match(home.headers['permissions-policy'], /microphone=\(self\)/);
    const resources = Array.from(home.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),m=>m[1]);
    assert.ok(resources.some(r=>r.endsWith('.js')));
    assert.ok(resources.some(r=>r.endsWith('.css')));
    for (const resource of resources) {
      const asset = await request(resource+'?v=1',200);
      assert.ok(asset.body.length);
      if(resource.endsWith('.js')) assert.match(asset.headers['content-type'],/javascript/);
      if(resource.endsWith('.css')) assert.match(asset.headers['content-type'],/text\/css/);
    }
    for (const image of fs.readdirSync(path.join(root,'src/assets/images'))) {
      assert.match((await request('/src/assets/images/'+image,200)).headers['content-type'], /^image\//);
    }
    await request('/favicon.ico',200);
    assert.equal((await request('/avery',200,'HEAD')).body,'');
    for (const route of ['/healthz','/api/healthz']) {
      const health = JSON.parse((await request(route,200)).body);
      assert.equal(health.mode,'studio');
      assert.equal(health.financialReady,false);
    }
    for (const route of ['/api/avery/memory','/api/v1/wallets','/server.cjs','/private.js','/assets/.hidden.js','/assets/demo.js.map','/assets/../index.html','/assets/%2e%2e/index.html']) await request(route,404);
    for (const method of ['POST','PUT','DELETE','PATCH']) await request('/api/avery/deploy/render',405,method);
    console.log('Avery studio HTTP and isolation checks passed');
  } finally {
    server.close();
    if (!built) fs.rmSync(root,{recursive:true,force:true});
  }
}
check().catch(err=>{console.error(err.message);process.exitCode=1;});
