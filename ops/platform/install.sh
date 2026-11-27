#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$ROOT"
command -v docker >/dev/null 2>&1 || { echo 'Docker is required.' >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo 'Docker Compose v2 is required.' >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo 'OpenSSL is required to generate local secrets.' >&2; exit 1; }
if [ ! -f .env ]; then
  cp .env.example .env
  DB_PASS=$(openssl rand -hex 32)
  ENC_KEY=$(openssl rand -hex 16)
  JWT_SECRET=$(openssl rand -hex 32)
  sed -i.bak "s|^AP_POSTGRES_PASSWORD=.*|AP_POSTGRES_PASSWORD=$DB_PASS|" .env
  sed -i.bak "s|^AP_ENCRYPTION_KEY=.*|AP_ENCRYPTION_KEY=$ENC_KEY|" .env
  sed -i.bak "s|^AP_JWT_SECRET=.*|AP_JWT_SECRET=$JWT_SECRET|" .env
  rm -f .env.bak
  chmod 600 .env
fi
for key in AP_POSTGRES_PASSWORD AP_ENCRYPTION_KEY AP_JWT_SECRET; do
  value=$(grep "^${key}=" .env | cut -d= -f2- || true)
  [ -n "$value" ] && [ "$value" != GENERATED_BY_INSTALL_SCRIPT ] || { echo "Missing $key in .env" >&2; exit 1; }
done
docker compose --env-file .env -f compose.yaml config >/dev/null
docker compose --env-file .env -f compose.yaml pull
docker compose --env-file .env -f compose.yaml up -d
echo 'Containers started. Check: docker compose --env-file .env -f compose.yaml ps'
echo 'Health check: curl http://127.0.0.1:8080/api/v1/health'
echo 'Keep ops/platform/.env private and back it up securely. Do not commit it.'