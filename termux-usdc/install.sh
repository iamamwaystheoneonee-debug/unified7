#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
unset NODE_OPTIONS NODE_PATH
cd "$(dirname "$0")"
: "${PREFIX:?Run in Termux}"
for tool in node npm flock termux-keystore stty; do command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }; done
node -e 'if (+process.versions.node.split(".")[0]<24) throw Error("Install Node 24 or newer")'
base="$HOME/.unified7/usdc"
mkdir -p "$base"
exec 9>>"$base/lock"
flock -n 9 || { echo 'Wallet or installer already running'; exit 73; }
[[ ! -e "$base/current" || -L "$base/current" ]] || { echo 'Unexpected application directory'; exit 1; }
app=$(mktemp -d "$base/app.XXXXXXXX")
cp package*.json *.mjs "$app/"
cp ../src/lib/{native-usdc-receipt,circle-wallet-readonly,vault-storage}.ts "$app/"
cd "$app"
npm ci --prefer-offline --ignore-scripts --omit=dev --no-audit --no-fund
shopt -s nullglob
node --test test.mjs *.test.mjs
node main.mjs help
cmd="$PREFIX/bin/u7"
if [[ -e "$cmd" ]] && ! grep -q '^# UNIFIED7 USDC launcher$' "$cmd"; then
  [[ ! -e "$base/previous.mjs" ]] || { echo 'Previous launcher already backed up'; exit 1; }
  cp -p "$cmd" "$app/previous.mjs"
  mv -T "$app/previous.mjs" "$base/previous.mjs"
fi
cat >"$app/u7" <<'WRAPPER'
#!/data/data/com.termux/files/usr/bin/bash
# UNIFIED7 USDC launcher
set -eu
umask 077
base="$HOME/.unified7/usdc"
case "${1:-}" in
  ""|balance|history|circle|send|setup) ;;
  *)
    if [[ -x "$base/previous.mjs" ]]; then exec "$base/previous.mjs" "$@"; fi
    echo 'Usage: u7 [balance|history|circle|send|setup]'
    exit 2 ;;

esac
unset NODE_OPTIONS NODE_PATH
exec flock -n -E 73 "$base/lock" node "$base/current/main.mjs" "$@"
WRAPPER
chmod 700 "$app/u7"
# Publish each entry by a same-filesystem rename under the shared lock.
next=$(mktemp "$PREFIX/bin/.u7.XXXXXXXX")
trap 'rm -f -- "$next"' EXIT
cp "$app/u7" "$next"
chmod 700 "$next"
ln -s "$app" "$app/next"
mv -Tf "$app/next" "$base/current"
mv -Tf "$next" "$cmd"
trap - EXIT
exec 9>&-
echo 'Installed u7'
if [[ -t 0 && ! -e "$base/wallet.json" ]]; then exec "$cmd" setup; fi
