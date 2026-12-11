#!/usr/bin/env bash
# exit on error
set -o errexit

echo "🚀 Starting Bulletproof Sovereignty Build..."

# Force Node Version (if not already set by Render)
# Current Gold Master Requirement: Node 22+
node --version

# Absolute Truth: We use NPM, not Yarn or Bun.
# We remove any auto-generated yarn files if Render injected them.
rm -rf yarn.lock
rm -rf .bundle

# Avoid running the package postinstall build before the explicit build below.
echo "Preparing reproducible dependency installation..."
npm pkg delete scripts.postinstall

# Install from the lockfile while retaining native dependency build scripts.
echo "📦 Installing dependencies via NPM..."
npm_config_build_from_source=true npm ci

# Build Web Assets & Hardened Backend
echo "🛠️ Compiling Production Gold Master..."
npm run build

echo "✅ Build Complete & Verified."
