#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
: "${PREFIX:?Run in Termux}"
for tool in node npm flock termux-keystore stty; do command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }; done
node -e 'if (+process.versions.node.split(".")[0]<24) throw Error("Install Node 24 or newer")'
base="$HOME/.unified7/usdc"
mkdir -p "$base"
app=$(mktemp -d "$base/app.XXXXXXXX")
cp package*.json *.mjs "$app/"
cp ../src/lib/{native-usdc-receipt,circle-wallet-readonly,vault-storage}.ts "$app/"
cd "$app"
npm ci --ignore-scripts --omit=dev --no-audit --no-fund
node --test test.mjs
node main.mjs help
cmd="$PREFIX/bin/u7"
if [[ -e "$cmd" ]] && ! grep -q '^# UNIFIED7 USDC launcher$' "$cmd"; then
  [[ ! -e "$base/previous.mjs" ]] || { echo 'Previous launcher already backed up'; exit 1; }
  cp -p "$cmd" "$base/previous.mjs"
fi
cat >"$app/u7" <<'WRAPPER'
#!/data/data/com.termux/files/usr/bin/bash
# UNIFIED7 USDC launcher
set -eu
umask 077
base="$HOME/.unified7/usdc"
case "${1:-}" in
  ""|balance|history|circle|send|setup) ;;
  *) exec "$base/previous.mjs" "$@" ;;
esac
unset NODE_OPTIONS NODE_PATH
exec flock -n -E 73 "$base/lock" node "$base/current/main.mjs" "$@"
WRAPPER
chmod 700 "$app/u7"
ln -sfn "$app" "$base/current"
cp "$app/u7" "$cmd.new"
chmod 700 "$cmd.new"
mv "$cmd.new" "$cmd"
echo 'Installed u7'
if [[ -t 0 && ! -e "$base/wallet.json" ]]; then exec "$cmd" setup; fi
