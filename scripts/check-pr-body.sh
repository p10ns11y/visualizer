#!/usr/bin/env bash
set -euo pipefail

ksp="KSP id: none yet, Linear workspace is at its free issue limit; to add when an issue can be created."
limit=120
body="${PR_BODY-}"
body="${body//$'\r'/}"
visible=$(perl -0777 -pe 's/<!--.*?-->//gs' <<<"$body")
fail=0

words=$(printf '%s\n' "$visible" | wc -w)
if (( words > limit )); then
  echo "FAIL: PR body is ${words} words; the limit is ${limit}" >&2
  fail=1
fi

if ! grep -qxF -- "$ksp" <<<"$body"; then
  echo "FAIL: PR body is missing the KSP line" >&2
  fail=1
fi

if ! grep -qE '^touches:[[:space:]]*[^[:space:]]' <<<"$body"; then
  echo "FAIL: PR body is missing a touches: line listing the paths it changes" >&2
  fail=1
fi

if (( fail )); then
  exit 1
fi
echo "OK: PR body is ${words} words, with the KSP line and a touches: line"
