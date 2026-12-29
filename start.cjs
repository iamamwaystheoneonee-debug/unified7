const fs = require('fs');
const path = require('path');

const serverCjsPath = path.join(__dirname, 'dist', 'server.cjs');
const indexHtmlPath = path.join(__dirname, 'dist', 'index.html');

const missingArtifacts = [serverCjsPath, indexHtmlPath]
  .filter((artifactPath) => !fs.existsSync(artifactPath) || !fs.statSync(artifactPath).isFile() || fs.statSync(artifactPath).size === 0);

if (missingArtifacts.length > 0) {
  console.error(
    '[Deploy Engine] Required production build artifact(s) are missing or empty:',
    missingArtifacts.map((artifactPath) => path.relative(__dirname, artifactPath)).join(', ')
  );
  console.error(
    '[Deploy Engine] Startup will not run a build. Check the Render build logs and redeploy after the build succeeds.'
  );
  process.exit(1);
}

if (process.platform === 'android') {
  const { prepareTermuxStartup } = require('./ops/termux/termux-startup-config.cjs');
  if (!prepareTermuxStartup(process.env, __dirname).configured) throw new Error('TERMUX_STARTUP_UNSUPPORTED_ANDROID_RUNTIME');
}

console.log('[Deploy Engine] Production artifacts verified. Launching dist/server.cjs...');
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
