#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$ROOT"

command -v docker >/dev/null 2>&1 || { echo 'Docker is required.' >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo 'Docker Compose v2 is required.' >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo 'Docker daemon is unavailable or current user lacks permission.' >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo 'OpenSSL is required to generate local secrets.' >&2; exit 1; }

if [ ! -f .env ]; then
  umask 077
  cp .env.example .env
  DB_PASS=$(openssl rand -hex 32)
  ENC_KEY=$(openssl rand -hex 16)
  JWT_SECRET=$(openssl rand -hex 32)
  sed -i.bak "s|^AP_POSTGRES_PASSWORD=.*|AP_POSTGRES_PASSWORD=$DB_PASS|" .env
  sed -i.bak "s|^AP_ENCRYPTION_KEY=.*|AP_ENCRYPTION_KEY=$ENC_KEY|" .env
  sed -i.bak "s|^AP_JWT_SECRET=.*|AP_JWT_SECRET=$JWT_SECRET|" .env
  rm -f .env.bak
  chmod 600 .env
  unset DB_PASS ENC_KEY JWT_SECRET
  echo 'Created a private .env with fresh local secrets (values not displayed).'
else
  echo 'Existing .env found; preserving its credentials.'
fi

for key in AP_POSTGRES_PASSWORD AP_ENCRYPTION_KEY AP_JWT_SECRET; do
  value=$(grep -F "${key}=" .env | cut -d= -f2- || true)
  [ -n "$value" ] && [ "$value" != GENERATED_BY_INSTALL_SCRIPT ] || {
    echo "Missing or placeholder value for $key in .env" >&2
    exit 1
  }
done

chmod 600 .env
docker compose --env-file .env -f compose.yaml pull

worker_token=$(grep -F "AP_WORKER_TOKEN=" .env | cut -d= -f2- || true)
if [ -z "$worker_token" ] || [ "$worker_token" = GENERATED_BY_INSTALL_SCRIPT ]; then
  echo 'Generating a private Activepieces worker token...'
  docker run --rm --env-file .env -v "$PWD:/out" --entrypoint node ghcr.io/activepieces/activepieces:0.94.0 -e '
    const fs = require("fs");
    const crypto = require("crypto");
    const jwt = require("jsonwebtoken");
    const secret = process.env.AP_JWT_SECRET;
    if (!secret) throw new Error("AP_JWT_SECRET is missing");
    const token = jwt.sign(
      { id: crypto.randomUUID(), type: "WORKER" },
      secret,
      { expiresIn: "100y", keyid: "1", algorithm: "HS256", issuer: "activepieces" }
    );
    const envPath = "/out/.env";
    const lines = fs.readFileSync(envPath, "utf8").split(/\\r?\\n/);
    let found = false;
    const updated = lines.map((line) => {
      if (line.startsWith("AP_WORKER_TOKEN=")) {
        found = true;
        return "AP_WORKER_TOKEN=" + token;
      }
      return line;
    });
    if (!found) updated.push("AP_WORKER_TOKEN=" + token);
    const tempPath = envPath + ".tmp";
    fs.writeFileSync(tempPath, updated.join("\\n").replace(/\\n*$/, "\\n"), { mode: 0o600 });
    const fd = fs.openSync(tempPath, "r");
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tempPath, envPath);
  '
fi
unset worker_token
chmod 600 .env

for key in AP_POSTGRES_PASSWORD AP_ENCRYPTION_KEY AP_JWT_SECRET AP_WORKER_TOKEN; do
  value=$(grep -F "${key}=" .env | cut -d= -f2- || true)
  [ -n "$value" ] && [ "$value" != GENERATED_BY_INSTALL_SCRIPT ] || {
    echo "Missing or placeholder value for $key in .env" >&2
    exit 1
  }
done

docker compose --env-file .env -f compose.yaml config --quiet
docker compose --env-file .env -f compose.yaml up -d --wait --wait-timeout 240

echo
echo 'UNIFIED7 isolated integration lab started.'
echo 'Local UI: http://127.0.0.1:8080'
echo 'Inspect:  docker compose --env-file .env -f compose.yaml ps'
echo 'Logs:     docker compose --env-file .env -f compose.yaml logs --tail=100'
echo 'Health:   curl --fail http://127.0.0.1:8080/api/v1/health'
echo 'Do not commit .env. No production ledger, wallet or signing keys are mounted.'
