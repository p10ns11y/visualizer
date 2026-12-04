#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
check="$here/check-dogfood.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail=0

run() {
  local want=$1
  local name=$2
  local body=$3
  shift 3
  : > "$tmp/files"
  if [[ $# -gt 0 ]]; then
    printf '%s\n' "$@" > "$tmp/files"
  fi
  set +e
  PR_BODY=$body bash "$check" --files-file "$tmp/files" >"$tmp/out" 2>"$tmp/err"
  local got=$?
  set -e
  if [[ "$got" -ne "$want" ]]; then
    echo "FAIL $name: want exit $want got $got" >&2
    cat "$tmp/out" "$tmp/err" >&2
    fail=1
  else
    echo "OK $name"
  fi
}

run 1 missing-line $'What\nWhy\n' 'scripts/check-dogfood.sh'
run 1 no-url $'Dogfood: tried this change locally\n' 'scripts/check-dogfood.sh'
run 1 indented $'  Dogfood: https://example.com/run\n' 'scripts/check-dogfood.sh'
run 1 mid-line $'See Dogfood: https://example.com/run\n' 'scripts/check-dogfood.sh'
run 1 mixed-docs $'What\n' 'README.md' 'scripts/check-dogfood.sh'
run 1 empty-list $'What\n'
run 1 nested-md $'What\n' 'src/prompt.md'
run 1 skill-md $'What\n' '.cursor/skills/x/SKILL.md'
run 1 requirements-txt $'What\n' 'requirements.txt'
run 1 rename-into-docs $'What\n' 'docs/x.ts' 'src/x.ts'
run 0 nested-docs $'What\n' 'docs/a/b.md'
run 0 root-readme $'What\n' 'README.md'
run 0 with-url $'What\nDogfood: https://github.com/p10ns11y/visualizer/actions/runs/47146506005\n' 'scripts/check-dogfood.sh'
run 0 markdown-link $'Dogfood: [log](https://example.com/eval)\n' '.github/workflows/dogfood-check.yml'
run 0 http-url $'Dogfood: http://example.com/eval\n' 'scripts/check-dogfood.sh'
run 0 crlf $'Dogfood: https://example.com/eval\r' 'scripts/check-dogfood.sh'
run 0 docs-md $'What\n' 'README.md'
run 0 docs-dir $'What\n' 'docs/evidence/shot.png'
run 0 docs-legal $'What\n' 'README.md' 'LICENSE' 'CHANGELOG.md' 'docs/a.txt' 'docs/old.md'

if [[ "$fail" -ne 0 ]]; then
  echo "FAIL: check-dogfood tests" >&2
  exit 1
fi
echo "OK: check-dogfood tests"
