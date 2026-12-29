'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const types = new Map(Object.entries({
  js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  svg: 'image/svg+xml', avif: 'image/avif', woff: 'font/woff', woff2: 'font/woff2',
  ttf: 'font/ttf', otf: 'font/otf'
}));
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
  'Content-Security-Policy': [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com", "img-src 'self' data: blob:",
    "media-src 'self' data: blob:", "connect-src 'self' blob: data:", "worker-src 'self' blob:",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
  ].join('; ')
};
const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0B0D11"/><path d="M7 25L16 6L25 25M10 19H22" fill="none" stroke="#D4A373" stroke-width="3"/></svg>';
const json = 'application/json; charset=utf-8';
const health = JSON.stringify({status:'alive', service:'unified7', mode:'studio', financialReady:false});

function headersForExport(res,body) {
  res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  res.end(body);
}

function createStudio(root = path.join(__dirname, 'studio')) {
  const files = new Map();
  const index = path.join(root, 'index.html');
  if (!fs.lstatSync(index).isFile()) throw new Error('Missing studio index');
  for (const route of ['/', '/index.html', '/avery', '/avery/']) {
    files.set(route, [index, 'text/html; charset=utf-8']);
  }
  files.set('/u7', [path.join(root,'u7.html'), 'text/html; charset=utf-8']);
  files.set('/u7.js', [path.join(root,'u7.js'), types.get('js')]);
  // Build the route table from the immutable image. Never turn a request into a disk path.
  function collect(folder, prefix) {
    for (const entry of fs.readdirSync(folder, {withFileTypes:true})) {
      const name = entry.name;
      if (!/^[a-zA-Z0-9_@-][a-zA-Z0-9_@.-]*$/.test(name)) continue;
      const route = prefix + '/' + name;
      const file = path.join(folder, name);
      if (entry.isDirectory()) {
        if (['/src','/src/assets','/src/assets/images','/assets','/fonts'].includes(route)
            || route.startsWith('/assets/') || route.startsWith('/src/assets/images/')) collect(file, route);
        continue;
      }
      const type = types.get(path.extname(name).slice(1).toLowerCase());
      if (!entry.isFile() || !type || !prefix || prefix === '/src' || prefix === '/src/assets') continue;
      if (prefix.startsWith('/src/assets/images') && !type.startsWith('image/')) continue;
      if (prefix === '/fonts' && !type.startsWith('font/')) continue;
      files.set(route, [file,type]);
    }
  }
  collect(root, '');
  return http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    const head = req.method === 'HEAD';
    function send(status, type, body) {
      res.writeHead(status, {...headers, 'Content-Type':type, 'Content-Length':Buffer.byteLength(body)});
      res.end(head ? undefined : body);
    }
    if (!head && req.method !== 'GET') {
      res.setHeader('Allow', 'GET, HEAD');
      return send(405,json,'{"ok":false,"error":"READ_ONLY"}');
    }
    if (route === '/healthz' || route === '/api/healthz') return send(200,json,health);
    if (route === '/favicon.ico') return send(200,'image/svg+xml',icon);
    const resource = files.get(route);
    if (!resource) return send(404,json,'{"ok":false,"error":"UNAVAILABLE_IN_STUDIO"}');
    fs.readFile(resource[0], (err, body) => {
      if (err) return send(500,json,'{"ok":false,"error":"ASSET_UNAVAILABLE"}');
      if (route === '/u7') {
        headersForExport(res,body);
        return;
      }
      send(200,resource[1],body);
    });
  });
}
if (require.main === module) {
  createStudio().listen(Number(process.env.PORT || 10000), '0.0.0.0', () => console.log('Avery studio listening'));
}
module.exports = {createStudio};
