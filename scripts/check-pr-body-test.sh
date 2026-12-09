#!/usr/bin/env bash
set -uo pipefail
here=$(dirname "$(readlink -f "$0")")
ksp="KSP id: none yet, Linear workspace is at its free issue limit; to add when an issue can be created."
fail=0

run() {
  local want="$1" name="$2" body="$3" got
  PR_BODY="$body" bash "$here/check-pr-body.sh" >/dev/null 2>&1 && got=0 || got=1
  if [[ "$got" == "$want" ]]; then
    echo "ok $name"
  else
    echo "not ok $name (exit $got, want $want)"
    fail=1
  fi
}

good=$'## What\nOne line.\n\n'"$ksp"$'\n\ntouches: apps/web/src/App.tsx\n'
run 0 complete "$good"
run 0 crlf "${good//$'\n'/$'\r\n'}"
run 1 empty ""
run 1 missing-ksp $'## What\nOne line.\n\ntouches: apps/web/src/App.tsx\n'
run 1 missing-touches $'## What\nOne line.\n\n'"$ksp"$'\n'
run 1 empty-touches $'## What\nOne line.\n\n'"$ksp"$'\n\ntouches:\n'
run 1 ksp-inline $'## What\nSee '"$ksp"$'\n\ntouches: a.ts\n'
run 1 too-long "$good $(for _ in $(seq 1 120); do printf 'w '; done)"
run 0 at-limit "$good $(n=$(( 120 - $(wc -w <<<"$good") )); for _ in $(seq 1 $n); do printf 'w '; done)"

footer=$'\n\n<!-- CURSOR_AGENT_PR_BODY_BEGIN\nhidden footer words one two three\nCURSOR_AGENT_PR_BODY_END -->\n'
run 0 hidden-footer "$good$footer"
run 0 at-limit-with-footer "$good $(n=$(( 120 - $(wc -w <<<"$good") )); for _ in $(seq 1 $n); do printf 'w '; done)$footer"
run 1 too-long-with-footer "$good $(for _ in $(seq 1 120); do printf 'w '; done)$footer"

exit $fail
