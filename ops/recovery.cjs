'use strict';
// This entrypoint must not load the private application in public recovery mode.
// Keep the sovereigns.ca public service isolated until a reviewed ledger reopening.
const publicAvery = process.env.RENDER_SERVICE_ID === 'srv-dandh86gekts738k9tpg';
if (publicAvery || process.env.UNIFIED7_PUBLIC_RECOVERY === 'true') {
  const http = require('node:http');
  const fs = require('node:fs');
  const path = require('node:path');
  const port = Number(process.env.PORT || 10000);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#061120">
<title>Avery · UNIFIED7</title><link rel="icon" type="image/png" href="/favicon.ico"><link rel="stylesheet" href="/recovery.css"><script defer src="/recovery.js"></script></head>
<body><header><strong>UNIFIED<span>7</span></strong><b>Recovery mode</b></header>
<main><section aria-label="Avery" id="avery"><img src="/avery-avatar.png" alt="Avery" width="165"><h1>Hi, I’m Avery.</h1><p>Account access is paused while the ledger is checked.</p></section>
<section class="status"><strong>Account access is paused.</strong>
<p>Sign-in, balances and transfers are locked during ledger recovery. Never share a password, verification code or recovery phrase.</p>
<a href="/">Refresh status <span aria-hidden="true">↻</span></a></section></main>
<footer>UNIFIED7 · Public status only</footer></body></html>`;
  const worker = `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('unified7-pwa-')||k==='sovereign-hub-cache-v1')await caches.delete(k);await self.clients.claim();await self.registration.unregister()})()));`;
  const asset = name => fs.readFileSync(path.join(__dirname,name));
  const files = new Map([
    ['/recovery.js',['text/javascript; charset=utf-8',asset('recovery.js')]],
    ['/recovery.css',['text/css; charset=utf-8',asset('recovery.css')]],
    ['/avery-avatar.png',['image/png',asset('../public/avery-avatar.png')]],
    ['/sw.js',['text/javascript; charset=utf-8',worker]]
  ]);
  files.set('/favicon.ico', files.get('/avery-avatar.png'));
  const live = JSON.stringify({status:'alive',service:'unified7',mode:'recovery',financialReady:false});
  const locked = JSON.stringify({mode:'recovery',isReady:false,financialReady:false,error:'LEDGER_RECOVERY_LOCKED'});
  const server = http.createServer((req,res)=>{
    const route = (req.url || '').split('?')[0];
    const send = (status,type,body)=>{
      res.writeHead(status,{
        'Content-Type':type,'Cache-Control':'no-store, max-age=0',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
        'X-UNIFIED7-Mode':'recovery',...(status===503?{'Retry-After':'300'}:{})
      });
      res.end(req.method==='HEAD'?undefined:body);
    };
    const json = 'application/json; charset=utf-8';
    if (req.method!=='GET' && req.method!=='HEAD') return send(503,json,locked);
    if (route==='/api/healthz' || route==='/healthz') return send(200,json,live);
    if (files.has(route)) return send(200,...files.get(route));
    if (['/','/index.html','/login','/dashboard','/avery'].includes(route)) return send(200,'text/html; charset=utf-8',html);
    return send(503,json,locked);
  });
  server.listen(port,'0.0.0.0',()=>console.log('UNIFIED7 public recovery listening on 0.0.0.0:'+server.address().port));
} else if (!process.env.UNIFIED7_PUBLIC_RECOVERY || process.env.UNIFIED7_PUBLIC_RECOVERY==='false') {
  require('./server.cjs');
} else {
  throw new Error('INVALID_RECOVERY_MODE');
}
