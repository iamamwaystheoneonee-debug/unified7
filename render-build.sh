#!/usr/bin/env bash
set -Eeuo pipefail

echo "[Render Build] Node: $(node --version)"
echo "[Render Build] npm: $(npm --version)"

# Install exactly the dependency graph recorded in package-lock.json.
# Keep lifecycle scripts enabled so native dependencies (including sqlite3)
# can install their required binaries.
npm ci --no-audit --no-fund

# Build exactly once during the build phase; start.cjs never builds at runtime.
npm run build

test -s dist/server.cjs
test -s dist/index.html

echo "[Render Build] Verified dist/server.cjs and dist/index.html."
