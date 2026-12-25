#!/bin/bash
#
# Vantage's demo server for a recording: restore the dump, seed, build, serve on :3270.
# Leave it running for run.mjs and capture-tile.mjs; Ctrl-C stops it and cleans up.
#
# The photos are the real backup (~3GB, on the external drive), linked at public/demo only
# while this runs. Next reads all of public/ before its first answer, and vantage's proxy.ts
# serves /demo/ without sign-in, so a link left behind makes every restart of the always-on
# Mac copy walk the whole backup and hand the photos to anyone who can reach it. That is what
# happened from 2026-08-03 to 2026-12-25, when the link was a README step nobody undid.
#
# It builds into .next-demo: the Mac copy (com.esther.vantage-web) serves .next.
set -euo pipefail

TOURS="$(cd "$(dirname "$0")" && pwd)"
PHOTOS="$HOME/blob-backups/vantage/photos"
cd "$HOME/Developer/vantage/web"

[ -d "$PHOTOS/" ] || { echo "no photo backup at $PHOTOS; is the external drive connected?" >&2; exit 1; }
if [ -e public/demo ] && [ ! -L public/demo ]; then echo "public/demo is not a symlink; look at it first" >&2; exit 1; fi

child=
saved="$(mktemp -d -t vantage-demo)"
cp tsconfig.json next-env.d.ts "$saved/"
cleanup() {
  trap - EXIT
  trap '' INT TERM HUP   # a second Ctrl-C must not cut this short
  rm -f public/demo
  if [ -n "$child" ]; then kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; fi
  rm -rf .next-demo
  # A build into another dist dir points both of these at it; put back what was there.
  cp "$saved/tsconfig.json" "$saved/next-env.d.ts" .
  rm -r "$saved"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# In the background and waited for, so a signal is handled now and not when the step ends.
step() { "$@" & child=$!; wait "$child"; child=; }

rm -f data/demo.db
step sqlite3 data/demo.db ".read $HOME/blob-backups/db/vantage.sql"
ln -sfn "$PHOTOS" public/demo

export TURSO_DATABASE_URL="file:$PWD/data/demo.db" TURSO_AUTH_TOKEN="" AUTH_TRUST_HOST=true NEXT_DIST_DIR=.next-demo
step node "$TOURS/seeds/vantage.mjs"
step npm run build
# This Mac only: the photos are open to anything that reaches this port.
step npm run start -- -H 127.0.0.1 -p "${PORT:-3270}"
