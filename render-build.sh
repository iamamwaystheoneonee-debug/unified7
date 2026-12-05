#!/usr/bin/env bash
set -Eeuo pipefail

echo "[Render Build] Node: $(node --version)"
echo "[Render Build] npm: $(npm --version)"

# Install the locked dependency graph. The package postinstall hook performs
# the production build once, including when Render invokes "bun install".
npm ci --no-audit --no-fund

# Fail the build if the postinstall build did not produce both runtime artifacts.
test -s dist/server.cjs
test -s dist/index.html

echo "[Render Build] Verified dist/server.cjs and dist/index.html."
