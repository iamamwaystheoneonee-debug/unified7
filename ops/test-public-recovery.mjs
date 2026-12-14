import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
for (const mode of [
 {UNIFIED7_PUBLIC_RECOVERY:'true'},
 {RENDER_SERVICE_ID:'srv-dandh86gekts738k9tpg',UNIFIED7_PUBLIC_RECOVERY:'false'}
]) {
const child=spawn(process.execPath,['dist/recovery.cjs'],{env:{NODE_ENV:'production',RENDER:'true',PORT:'0',...mode},stdio:['ignore','pipe','inherit']});
const timeout=setTimeout(()=>child.kill(),15000);
try {
 const [chunk]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('early exit')})]);
 const port=/0\.0\.0\.0:(\d+)/.exec(String(chunk))?.[1];
 assert.ok(port);
 async function check(url,status,method='GET'){
   const r=await fetch('http://127.0.0.1:'+port+url,{method});
   assert.equal(r.status,status,url);
   assert.match(r.headers.get('cache-control'),/no-store/);
   assert.equal(r.headers.get('x-unified7-mode'),'recovery');
   return r;
 }
 const html = await (await check('/',200)).text();
 assert.match(html,/Account access is paused/);
 assert.ok(html.includes('<title>Avery · UNIFIED7</title>'));
 assert.ok(html.includes('id="avery"'));
 assert.ok(html.includes('href="/favicon.ico"'));
 const icon = await check('/favicon.ico',200);
 assert.equal(icon.headers.get('content-type'),'image/png');
 assert.deepEqual(await icon.arrayBuffer(),await (await check('/avery-avatar.png',200)).arrayBuffer());
 await check('/favicon.ico?v=1',200,'HEAD');
 await check('/favicon.ico',503,'POST');
 assert.equal((await (await check('/api/healthz',200)).json()).financialReady,false);
 for(const asset of ['/recovery.js','/recovery.css','/avery-avatar.png','/sw.js']) assert.ok((await (await check(asset,200)).arrayBuffer()).byteLength>100);
 for(const route of ['/api/runtime-readiness','/api/readyz','/api/v1/wallets','/api/v1/profile','/api/v1/transactions','/api/v1/trust/grants','/api/v1/ai/memory','/database.json','/server.cjs','/.env','/assets/app.js']){
   assert.equal((await (await check(route,503)).json()).isReady,false);
 }
 for(const verb of ['POST','PUT','PATCH','DELETE','OPTIONS']) await check('/api/login',503,verb);
 assert.equal(fs.existsSync('dist/database.json'),false);
 console.log('Public recovery mode passed HTTP isolation checks');
}finally{clearTimeout(timeout);child.kill();}
}
