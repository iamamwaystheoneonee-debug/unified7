#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v docker >/dev/null || { echo "Docker is required. Install Docker Desktop (Windows/macOS) or Docker Engine (Linux)." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose v2 is required." >&2; exit 1; }
command -v openssl >/dev/null || { echo "OpenSSL is required to generate local secrets." >&2; exit 1; }
if [ -e .env ]; then
  echo ".env already exists; refusing to overwrite secrets."
  exit 1
fi
umask 077
cat > .env <<'EOF'
# Generated locally by ops/open-source/install-activepieces.sh.
# Never commit this file or copy secrets into GitHub.
AP_API_KEY=
AP_ENCRYPTION_KEY=
AP_JWT_SECRET=
AP_ENVIRONMENT=prod
AP_FRONTEND_URL=http://localhost:8080
AP_WEBHOOK_TIMEOUT_SECONDS=30
AP_TRIGGER_DEFAULT_POLL_INTERVAL=5
AP_POSTGRES_DATABASE=activepieces
AP_POSTGRES_HOST=postgres
AP_POSTGRES_PORT=5432
AP_POSTGRES_USERNAME=postgres
AP_POSTGRES_PASSWORD=
AP_EXECUTION_MODE=UNSANDBOXED
AP_REDIS_HOST=redis
AP_REDIS_PORT=6379
AP_FLOW_TIMEOUT_SECONDS=600
AP_TELEMETRY_ENABLED=false
AP_TOOL_SEARCH_ENABLED=false
EOF
set_env() {
  local key="$1" value="$2"
  if grep -q "^\${key}=" .env; then
    sed -i.bak "s|^\${key}=.*|\${key}=\${value}|" .env
    rm -f .env.bak
  fi
}
set_env AP_API_KEY "$(openssl rand -hex 32)"
set_env AP_ENCRYPTION_KEY "$(openssl rand -hex 16)"
set_env AP_JWT_SECRET "$(openssl rand -hex 32)"
set_env AP_POSTGRES_PASSWORD "$(openssl rand -hex 32)"
echo "Generated .env with local-only secrets. Back it up securely; never commit it."
docker compose -f ops/open-source/activepieces.compose.yml --env-file .env pull
docker compose -f ops/open-source/activepieces.compose.yml --env-file .env up -d
echo "Stack started. Check: docker compose -f ops/open-source/activepieces.compose.yml --env-file .env ps"
echo "Local UI: http://127.0.0.1:8080"
