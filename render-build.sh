#!/usr/bin/env bash
set -euo pipefail

node --version
npm ci --include=dev
npm run compile_applet
