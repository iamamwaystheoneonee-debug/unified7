// Invoke esbuild through its JS API so there is exactly one entry point on
// native Android/Termux and in the Linux Docker builder.
const path = require('node:path');
const { build } = require('esbuild');

function buildServer(root = path.resolve(__dirname, '..')) {
  return build({
    absWorkingDir: root,
    entryPoints: ['server.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    sourcemap: true,
    outfile: 'dist/server.cjs',
    logLevel: 'info',
  });
}

if (require.main === module) {
  buildServer().catch(() => { process.exitCode = 1; });
}

module.exports = { buildServer };
