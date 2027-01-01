#!/bin/bash
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(cd "$here/../../.." && pwd -P)

stale() {
  [ ! -f node_modules/.package-lock.json ] || [ "$1" -nt node_modules/.package-lock.json ]
}

if grep -q '"skills/excalimate-cli/scripts"' "$repo/package.json" 2>/dev/null; then
  cd "$repo"
  if stale package-lock.json; then npm ci; fi
  npm run build --silent \
    --workspace @excalimate/project-schema \
    --workspace @excalimate/animation-core \
    --workspace @excalimate/mcp-server
  echo "ready: excalimate repo at $repo, build uses local mcp-server"
else
  cd "$here"
  if stale package.json; then npm install; fi
  echo "ready: published @excalimate packages in $here/node_modules"
fi
