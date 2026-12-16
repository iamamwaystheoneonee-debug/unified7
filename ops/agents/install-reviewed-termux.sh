#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

ROOT="${UNIFIED7_REPO_DIR:-$HOME/unified7}"
TARGET="${UNIFIED7_REVIEW_DIR:-$HOME/unified7-review}"
BASE=fcbb888ab821256a66d26521bedc77c6e28a86a0
AVERY=5cf00edc0d453dd2623246eb28fdad2d8fe4098a
CONSOLIDATION=eb7188575063a7f9c1f8398beb71c0e9d8835de1

for cmd in git node npm; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Missing $cmd. Install with pkg install git nodejs-lts"; exit 2; }
done
git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null
if [[ -e "$TARGET" ]]; then
  echo "Target already exists: $TARGET"
  echo "Review it or set UNIFIED7_REVIEW_DIR to a new path."
  exit 3
fi

git -C "$ROOT" fetch --no-tags origin \
  fix/avery-authenticated-review-20261216 \
  feature/eth-usdc-consolidation-review-20261216

git -C "$ROOT" worktree add --detach "$TARGET" "$CONSOLIDATION"
git -C "$TARGET" diff --quiet
git -C "$TARGET" diff --cached --quiet

if ! git -C "$ROOT" diff "$BASE" "$AVERY" | git -C "$TARGET" apply --3way --index; then
  echo "Could not combine reviewed changes. Worktree preserved at $TARGET for inspection."
  exit 4
fi

cd "$TARGET"
npm ci --ignore-scripts
npm run lint
npx vite build
node -e 'require("esbuild").build({entryPoints:["server.ts"],bundle:true,platform:"node",format:"cjs",packages:"external",sourcemap:true,outfile:"dist/server.cjs"}).catch(e=>{console.error(e);process.exit(1)})'
node --check dist/server.cjs
npm test

echo "Review installation passed at $TARGET"
echo "The existing checkout, server, database, vault and production deployment were not changed."
echo "This validates a local build. It does not start the app or enable financial execution."
