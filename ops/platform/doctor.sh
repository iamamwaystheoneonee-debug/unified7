#!/usr/bin/env sh
# Read-only diagnostics for the isolated Activepieces lab.
# Does not pull images, start/stop containers, change credentials, or touch UNIFIED7 production data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$ROOT"

fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'PASS: %s\n' "$1"; }

command -v docker >/dev/null 2>&1 || fail "Docker CLI is not installed."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is unavailable."
docker info >/dev/null 2>&1 || fail "Docker daemon is unavailable or permission denied."
[ -f .env ] || fail "Missing ops/platform/.env. Run install.sh only after reviewing its effects."
[ -r .env ] || fail ".env is not readable by the current user."

# Do not print or source the environment file: it contains credentials.
for key in AP_POSTGRES_DATABASE AP_POSTGRES_USERNAME AP_POSTGRES_PASSWORD AP_ENCRYPTION_KEY AP_JWT_SECRET AP_WORKER_TOKEN; do
  value=$(grep -F "${key}=" .env | cut -d= -f2- || true)
  [ -n "$value" ] && [ "$value" != GENERATED_BY_INSTALL_SCRIPT ] || fail "Missing or placeholder setting: $key"
done
pass "Required local settings exist (values withheld)."

docker compose --env-file .env -f compose.yaml config --quiet || fail "Compose configuration validation failed."
pass "Compose configuration validates."

# Compose reports service state only; do not dump container environment or logs.
state_json=$(docker compose --env-file .env -f compose.yaml ps --format json) || fail "Unable to inspect Compose service state."
STATE_JSON="$state_json" node --input-type=commonjs -e '
const rows = JSON.parse(process.env.STATE_JSON || "[]");
const required = ["activepieces", "activepieces-worker", "postgres", "redis"];
const failures = [];
for (const name of required) {
  const row = rows.find((item) => item.Service === name || item.Name?.includes(name));
  if (!row) { failures.push(name + ": not created"); continue; }
  const state = String(row.State || "").toLowerCase();
  const health = String(row.Health || "").toLowerCase();
  if (state !== "running") failures.push(name + ": " + (state || "unknown"));
  if (["activepieces", "postgres", "redis"].includes(name) && health !== "healthy")
    failures.push(name + ": health=" + (health || "not reported"));
}
if (failures.length) {
  process.stderr.write("FAIL: " + failures.join("; ") + "\\n");
  process.exit(1);
}
process.stdout.write("PASS: all four lab services are running; app and data healthchecks are healthy.\\n");
' || fail "One or more lab services are not healthy."

if command -v curl >/dev/null 2>&1; then
  curl --silent --show-error --fail --max-time 5 http://127.0.0.1:8080/api/v1/health >/dev/null || fail "Local Activepieces health endpoint failed."
  pass "Local Activepieces health endpoint responds."
else
  printf 'WARN: curl is unavailable; skipped HTTP health probe.\n'
fi

printf '\nDiagnostics complete. No containers or credentials were changed.\n'
