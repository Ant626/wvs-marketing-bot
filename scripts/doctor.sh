#!/usr/bin/env bash
set -uo pipefail

fail=0

check_ok() { echo "OK    $1"; }
check_fail() { echo "FAIL  $1"; fail=1; }

# Node version must match .nvmrc exactly.
if [ -f .nvmrc ]; then
  want_node="v$(cat .nvmrc)"
  have_node="$(node -v 2>/dev/null || echo missing)"
  if [ "$have_node" = "$want_node" ]; then
    check_ok "node $have_node"
  else
    check_fail "node: have '$have_node', want '$want_node' (run: nvm use)"
  fi
else
  check_fail "node: .nvmrc not found"
fi

# ffmpeg must be on PATH.
if command -v ffmpeg >/dev/null 2>&1; then
  check_ok "ffmpeg $(ffmpeg -version | head -n1 | awk '{print $3}')"
else
  check_fail "ffmpeg: not installed (brew install ffmpeg)"
fi

# psql must be on PATH.
if command -v psql >/dev/null 2>&1; then
  check_ok "psql $(psql --version | awk '{print $3}')"
else
  check_fail "psql: not installed (brew install postgresql@16)"
fi

# DATABASE_URL must be set, either in the environment or in .env.local.
db_url="${DATABASE_URL:-}"
if [ -z "$db_url" ] && [ -f .env.local ]; then
  db_url="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
fi
if [ -n "$db_url" ]; then
  check_ok "DATABASE_URL set"
else
  check_fail "DATABASE_URL: not set (copy .env.example to .env.local and fill it in)"
fi

exit $fail
