#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
: "${PREFIX:?Run in Termux}"
case "$PREFIX" in
  /data/data/com.termux/files/usr|/data/user/0/com.termux/files/usr) ;;
  *) echo "STOP: the U7 wallet installer is available only inside the official Termux app." >&2; exit 2 ;;
esac
case "$HOME" in
  /data/data/com.termux/files/home|/data/data/com.termux/files/home/*|/data/user/0/com.termux/files/home|/data/user/0/com.termux/files/home/*) ;;
  *) echo "STOP: HOME must be inside the Termux private app directory." >&2; exit 2 ;;
esac
cd "$(dirname "$0")"
command -v node >/dev/null || pkg install -y nodejs-lts
command -v npm >/dev/null || pkg install -y npm
case "$(command -v node)" in
  "$PREFIX"/bin/node|"$PREFIX"/bin/nodejs) ;;
  *) echo "STOP: Node.js must be installed inside Termux." >&2; exit 2 ;;
esac
app=$(mktemp -d "$PREFIX/lib/u7-send.XXXXXXXX")
cp package.json package-lock.json runtime.mjs runtime.test.mjs tui.mjs tui.test.mjs send.mjs send.test.mjs "$app/"
cd "$app"
npm ci --ignore-scripts --no-audit --no-fund
node --test runtime.test.mjs tui.test.mjs send.test.mjs
launcher=$(mktemp "$PREFIX/bin/.u7-send.XXXXXXXX")
printf '#!%s/bin/bash\nexec "%s/bin/node" "%s/send.mjs" "$@"\n' "$PREFIX" "$PREFIX" "$app" > "$launcher"
chmod 700 "$launcher"
mv -f "$launcher" "$PREFIX/bin/u7-send"
echo "Installed u7-send"
