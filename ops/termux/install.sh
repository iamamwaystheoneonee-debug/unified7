#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
: "${PREFIX:?Run in Termux}"
cd "$(dirname "$0")"
command -v node >/dev/null || pkg install -y nodejs-lts
command -v npm >/dev/null || pkg install -y npm
app=$(mktemp -d "$PREFIX/lib/u7-send.XXXXXXXX")
cp package.json package-lock.json send.mjs send.test.mjs wallet.mjs wallet.js wallet.html wallet.test.mjs "$app/"
cd "$app"
npm ci --ignore-scripts --no-audit --no-fund
node --test send.test.mjs wallet.test.mjs
launcher=$(mktemp "$PREFIX/bin/.u7-send.XXXXXXXX")
printf '#!%s/bin/bash\nexec "%s/bin/node" "%s/send.mjs" "$@"\n' "$PREFIX" "$PREFIX" "$app" > "$launcher"
chmod 700 "$launcher"
mv -f "$launcher" "$PREFIX/bin/u7-send"
echo "Installed u7-send"
