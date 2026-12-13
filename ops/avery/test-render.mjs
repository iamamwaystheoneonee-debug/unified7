// Render the pinned model on an isolated loopback page with the runner's Chrome.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const model = await readFile('public/models/avery.glb');
const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { mountAvery } from './src/lib/avery-scene.mjs';
    import { wordMotion } from './src/lib/avery-mouth.mjs';
    async function test() {
      const pose = { current: { mode: 'idle', full: false, start: 0 } };
      const host = document.getElementById('host');
      const cleanup = await mountAvery(host, pose, new AbortController().signal);
      const canvas = host.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      function sample() {
        return new Promise(resolve => requestAnimationFrame(() => {
          const bytes = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
          let pixels = 0;
          for (let i = 3; i < bytes.length; i += 4) if (bytes[i] > 64) pixels++;
          resolve(pixels);
        }));
      }
      async function renderedPixels() {
        for (let i = 0; i < 60; i++) {
          const count = await sample();
          if (count > 0) return count;
        }
        return 0;
      }
      const portrait = await renderedPixels();
      pose.current = { mode: 'speaking', full: true, motion: wordMotion('hello'), start: performance.now() };
      await new Promise(done => setTimeout(done, 180));
      const body = await renderedPixels();
      cleanup();
      if (portrait < 500 || body < 500 || portrait === body || host.querySelector('canvas')) {
        throw Error('Render or cleanup failed ' + portrait + ' / ' + body);
      }
      return 'PASS portrait pixels ' + portrait + ' body pixels ' + body;
    }
    test().catch(error => 'FAIL ' + error.message).then(body => fetch('/result', { method:'POST', body }));
  ` }, bundle: true, write: false
});
const profile = await mkdtemp(join(tmpdir(), 'avery-smoke-'));
let resolveResult;
const result = new Promise(resolve => { resolveResult = resolve; });
const server = createServer((req,res) => {
  if (req.url === '/') return res.writeHead(200, {'Content-Type':'text/html'}).end('<div id="host" style="width:320px;height:380px"></div><script src="/check.js"></script>');
  if (req.url === '/check.js') return res.writeHead(200, {'Content-Type':'application/javascript'}).end(outputFiles[0].contents);
  if (req.url === '/models/avery.glb') return res.end(model);
  if (req.url === '/result' && req.method === 'POST') {
    let data = '';
    req.on('data', part => { data += part; });
    req.on('end', () => { res.end(); resolveResult(data); });
    return;
  }
  res.writeHead(404).end();
});
server.listen(0, '127.0.0.1');
await once(server,'listening');
const browser = spawn('google-chrome', ['--headless', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--disable-background-networking', '--no-first-run',
  '--user-data-dir=' + profile, 'http://127.0.0.1:' + server.address().port], {stdio:'inherit'});
browser.on('error', error => resolveResult(error.message));
browser.on('exit', code => resolveResult('Chrome exited ' + code));
const timeout = setTimeout(() => resolveResult('Render timeout'), 90000);
try {
  const outcome = await result;
  if (!outcome.startsWith('PASS ')) throw Error(outcome);
  console.log(outcome);
} finally {
  clearTimeout(timeout);
  server.close();
  browser.kill();
  if (browser.pid && browser.exitCode == null && !browser.signalCode) await once(browser,'exit');
  await rm(profile, { recursive:true, force:true, maxRetries:3 });
}
