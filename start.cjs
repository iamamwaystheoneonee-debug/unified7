const fs = require('fs');
const { execSync } = require('child_process');
const path = require('path');

const serverCjsPath = path.join(__dirname, 'dist', 'server.cjs');
const indexHtmlPath = path.join(__dirname, 'dist', 'index.html');

if (!fs.existsSync(serverCjsPath) || !fs.existsSync(indexHtmlPath)) {
  console.log('[Deploy Engine] Production build missing. Executing automated build step...');
  try {
    execSync('npm run compile_applet', { cwd: __dirname, stdio: 'inherit' });
  } catch (err) {
    console.error('[Deploy Engine] Build execution error:', err);
    process.exit(1);
  }
}

if (!fs.existsSync(serverCjsPath) || !fs.existsSync(indexHtmlPath)) {
  console.error('[Deploy Engine] Build did not produce both the server bundle and frontend entry point.');
  process.exit(1);
}

console.log('[Deploy Engine] Production build verified. Launching dist/server.cjs...');
require(serverCjsPath);

async function verifyCircleSandboxKey() {
  const apiKey = process.env.Circle_sandbox_key?.trim();
  if (!apiKey) {
    console.info('[CIRCLE-SANDBOX] Authentication check skipped: Circle_sandbox_key is unset.');
    return;
  }

  try {
    const response = await fetch('https://api-sandbox.circle.com/v1/configuration', {
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      console.info('[CIRCLE-SANDBOX] Authentication verified.');
    } else {
      console.warn(`[CIRCLE-SANDBOX] Authentication check returned HTTP ${response.status}.`);
    }
    await response.body?.cancel();
  } catch {
    console.warn('[CIRCLE-SANDBOX] Authentication check could not complete.');
  }
}

void verifyCircleSandboxKey();
