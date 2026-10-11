const fs = require('fs');
const { execSync } = require('child_process');
const path = require('path');

const serverCjsPath = path.join(__dirname, 'dist', 'server.cjs');
const indexHtmlPath = path.join(__dirname, 'dist', 'index.html');

if (!fs.existsSync(serverCjsPath) || !fs.existsSync(indexHtmlPath)) {
  console.log('[Deploy Engine] Production build missing. Executing automated build step...');
  try {
    execSync('npm run build', { stdio: 'inherit' });
  } catch (err) {
    console.error('[Deploy Engine] Build execution error:', err);
    process.exit(1);
  }
}

console.log('[Deploy Engine] Production build verified. Launching dist/server.cjs...');
require(serverCjsPath);
