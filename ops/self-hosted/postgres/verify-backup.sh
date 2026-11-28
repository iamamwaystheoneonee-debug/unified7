#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ $# -ne 1 ]]; then echo "Usage: AGE_IDENTITY_FILE=/path/to/identity $0 backup.dump.age" >&2; exit 2; fi
archive="$1"
: "${AGE_IDENTITY_FILE:?Set AGE_IDENTITY_FILE to your private age identity file}"
[[ -f "$archive" && -f "$archive.sha256" ]] || { echo "ERROR: backup or checksum file missing." >&2; exit 2; }
command -v age >/dev/null || { echo "ERROR: age executable is required." >&2; exit 2; }
command -v pg_restore >/dev/null || { echo "ERROR: pg_restore executable is required." >&2; exit 2; }
sha256sum --check "$archive.sha256"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
age -d -i "$AGE_IDENTITY_FILE" -o "$tmp" "$archive"
test -s "$tmp"
pg_restore --list "$tmp" >/dev/null
echo "PASS: checksum valid, decrypt succeeded, archive catalog readable."
echo "NOTE: This verifies archive readability only; it does not restore data or prove application-level integrity."
