#!/usr/bin/env sh
set -eu
: "${AVERY_WORKER_DATABASE_URL:?Configure dedicated Avery worker database first}"
command -v node >/dev/null
cd "$(dirname "$0")"
exec node supervise-worker.mjs
