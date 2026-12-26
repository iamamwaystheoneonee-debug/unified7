#!/data/data/com.termux/files/usr/bin/bash
# Apply only the reviewed local continuity files to an existing native checkout.
set -euo pipefail
umask 077
: "${PREFIX:?Run from native Termux}"
case "$PREFIX" in
  /data/data/com.termux/files/usr|/data/user/0/com.termux/files/usr) ;;
  *) echo 'Native Termux required'; exit 2 ;;
esac
[[ "$HOME" == "${PREFIX%/usr}/home" ]] || { echo 'Incorrect Termux home'; exit 2; }
repo="$HOME/unified7"
cd "$repo"
git rev-parse --is-inside-work-tree >/dev/null
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || { echo 'Pass the exact reviewed source commit'; exit 2; }
revision="$1"
base=6b4a8bbb3a2f5d953b1940a14567e8d7750cddef
git cat-file -e "$revision^{commit}"
git merge-base --is-ancestor "$base" "$revision" || { echo 'Unexpected source history'; exit 2; }

root="$HOME/.unified7"
mkdir -p "$root/bin" "$root/logs"
exec 8>"$root/local-continuity-install.lock"
flock -n -E 73 8 || { echo 'Continuity installation already running'; exit 73; }
work=$(mktemp -d "$root/bin/continuity.XXXXXXXX")
state="$work/state"
echo STAGING >"$state"
trap 'code=$?; if [[ "$code" != 0 ]]; then printf "STOPPED:%s\n" "$code" >"$state"; echo "Stopped safely; diagnostic directory: $work" >&2; fi' EXIT

for name in local-supervisor.mjs local-supervisor.test.mjs; do
  git show "$revision:ops/termux/$name" >"$work/$name"
done
node --check "$work/local-supervisor.mjs"
node --test "$work/local-supervisor.test.mjs"

# Test the API patch against a copy of the device's real source. The old or
# unrecognized device source is never overwritten by a fetched whole file.
mkdir -p "$work/stage/src/lib"
api=src/lib/api-client.ts
[[ -f "$api" && ! -L "$api" ]] || { echo 'Expected regular API client source'; exit 2; }
cp -p "$api" "$work/api-client.before.ts"
cp -p "$api" "$work/stage/$api"
git show "$revision:src/lib/api-client-local-pin.test.mjs" >"$work/stage/src/lib/api-client-local-pin.test.mjs"
printf '{"type":"module"}\n' >"$work/stage/package.json"
git diff --no-ext-diff "$base" "$revision" -- "$api" >"$work/api-client.patch"
[[ -s "$work/api-client.patch" ]] || { echo 'Missing expected API patch'; exit 2; }
(
  cd "$work/stage"
  if git apply --check "$work/api-client.patch"; then
    git apply "$work/api-client.patch"
  elif git apply --reverse --check "$work/api-client.patch"; then
    echo 'Local API protection already present'
  else
    echo 'Device API source differs; reconcile before applying' >&2
    exit 2
  fi
  node --experimental-strip-types --test src/lib/api-client-local-pin.test.mjs
)
# Detect simultaneous edits before atomically installing only the tested file.
cmp -s "$api" "$work/api-client.before.ts" || { echo 'API source changed during tests; no overwrite'; exit 2; }
if ! cmp -s "$api" "$work/stage/$api"; then
  temp=$(mktemp "$(dirname "$api")/.api-client.XXXXXXXX")
  cp -p "$work/stage/$api" "$temp"
  mv -f "$temp" "$api"
fi
echo SOURCE_VERIFIED >"$state"

# Existing supervisor lock detection is intentionally advisory; the new
# supervisor acquires the same exclusive lock itself.
if flock -n "$root/server-supervisor.lock" true; then
  nohup node "$work/local-supervisor.mjs" </dev/null >>"$root/logs/server-supervisor.log" 2>&1 8>&- &
  for _ in $(seq 1 10); do
    if ! flock -n "$root/server-supervisor.lock" true; then break; fi
    sleep 1
  done
  if flock -n "$root/server-supervisor.lock" true; then
    echo 'Supervisor did not acquire lock; see private supervisor log' >&2
    exit 2
  fi
else
  echo 'Existing supervisor active; leaving it alone.'
fi
echo SUPERVISOR_VERIFIED >"$state"

# A failed lint/build must not stop the live server or publish a replacement
# wallet. Preserve the currently served artifacts before rebuilding.
npm run lint >"$work/lint.log" 2>&1 || { tail -25 "$work/lint.log"; exit 3; }
node --import tsx --test src/lib/pin-auth.test.ts >"$work/pin-tests.log" 2>&1 || { tail -25 "$work/pin-tests.log"; exit 3; }
[[ -s dist/server.cjs && -s dist/index.html ]] || { echo 'Existing artifacts missing: manual reconciliation needed'; exit 3; }
cp -a dist "$work/dist-before"
if ! npm run build >"$work/build.log" 2>&1 || [[ ! -s dist/server.cjs || ! -s dist/index.html ]]; then
  tail -25 "$work/build.log"
  # A failed build may have cleared or partially written dist. Quarantine
  # those artifacts and restore the last existing build, never the ledger.
  if [[ -e dist ]]; then mv dist "$work/dist-failed"; fi
  cp -a "$work/dist-before" dist
  echo "Build failed; original app artifacts restored from $work/dist-before" >&2
  exit 3
fi
echo BUILD_VERIFIED >"$state"
printf 'Server health: '
curl -fsS --max-time 3 http://127.0.0.1:3000/api/healthz || true
printf '\n'
echo 'Build verified. Existing server was not restarted: preserve any live verified owner authorization until it is safe to activate the new server bundle.'
echo "Private diagnostics: $work"
trap - EXIT
