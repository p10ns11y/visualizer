#!/usr/bin/env bash
set -euo pipefail

files_file=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --files-file)
      files_file="${2:?}"
      shift 2
      ;;
    *)
      echo "usage: check-dogfood.sh [--files-file PATH]" >&2
      exit 2
      ;;
  esac
done

files=()
if [[ -n "$files_file" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" ]] && continue
    files+=("$line")
  done < "$files_file"
else
  repo="${GH_REPO:?GH_REPO is required when --files-file is omitted}"
  num="${PR_NUMBER:?PR_NUMBER is required when --files-file is omitted}"
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" ]] && continue
    files+=("$line")
  done < <(gh api --paginate "repos/${repo}/pulls/${num}/files" --jq '.[] | .filename, (.previous_filename // empty)')
fi

is_docs_path() {
  local f="${1#./}"
  case "$f" in
    docs|docs/*) return 0 ;;
    */*) return 1 ;;
    *.md) return 0 ;;
    LICENSE|LICENSE.*|LICENCE|LICENCE.*) return 0 ;;
    NOTICE|NOTICE.*) return 0 ;;
    CHANGELOG|CHANGELOG.*) return 0 ;;
    AUTHORS|AUTHORS.*) return 0 ;;
    COPYING|COPYING.*) return 0 ;;
    CONTRIBUTING|CONTRIBUTING.*) return 0 ;;
    CODE_OF_CONDUCT|CODE_OF_CONDUCT.*) return 0 ;;
    *) return 1 ;;
  esac
}

docs_only=0
if [[ ${#files[@]} -gt 0 ]]; then
  docs_only=1
  for f in "${files[@]}"; do
    if ! is_docs_path "$f"; then
      docs_only=0
      break
    fi
  done
fi

if [[ "$docs_only" -eq 1 ]]; then
  echo "OK: docs-only PR; Dogfood line not required"
  exit 0
fi

body="${PR_BODY-}"
if printf '%s\n' "$body" | grep -qE '^Dogfood:.*(https?://[^[:space:])>]+)'; then
  echo "OK: Dogfood line with URL present"
  exit 0
fi

echo "FAIL: PR body must include a line starting with Dogfood: and a URL (http or https) to the visualizer run or eval log. Docs-only PRs are exempt." >&2
exit 1
