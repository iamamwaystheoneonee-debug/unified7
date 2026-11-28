'use strict';

const fs = require('node:fs');
const path = require('node:path');

const serverBundle = path.resolve(__dirname, 'dist', 'server.cjs');
const clientBundle = path.resolve(__dirname, 'dist', 'index.html');

function fail(message, error) {
  console.error('[Startup] FATAL:', message);
  if (error) console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
}

if (Number(process.versions.node.split('.')[0]) < 22) {
  fail(`Node.js 22 or newer is required; received ${process.versions.node}.`);
} else if (!fs.existsSync(serverBundle) || !fs.statSync(serverBundle).isFile()) {
  fail(`Production server bundle is missing: ${serverBundle}. Run the Render build command before starting the service.`);
} else if (!fs.existsSync(clientBundle) || !fs.statSync(clientBundle).isFile()) {
  fail(`Production client bundle is missing: ${clientBundle}. Run the Render build command before starting the service.`);
} else {
  console.log('[Startup] Production artifacts verified.');
  console.log(`[Startup] Node.js ${process.versions.node}; NODE_ENV=${process.env.NODE_ENV || 'unset'}; PORT=${process.env.PORT || 'unset'}`);
  try {
    require(serverBundle);
  } catch (error) {
    fail('The production server bundle could not be loaded.', error);
  }
}
