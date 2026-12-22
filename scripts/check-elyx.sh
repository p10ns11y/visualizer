#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

mapfile -t ELYX_PROJECTS < <(find . -maxdepth 4 -name "elyx.json" -not -path "*/node_modules/*" -not -path "*/.git/*" | sort)

if [[ ${#ELYX_PROJECTS[@]} -eq 0 ]]; then
  echo "check:elyx — no elyx.json projects found; skipping."
  exit 0
fi

if ! command -v elyx >/dev/null 2>&1; then
  echo "check:elyx — elyx CLI not found on PATH. Install with: npm install --global @elyx-design/cli"
  if [[ "${ELYX_REQUIRE_CLI:-0}" == "1" ]]; then
    exit 1
  fi
  exit 0
fi

echo "check:elyx — using $(elyx --version)"
status=0
for cfg in "${ELYX_PROJECTS[@]}"; do
  proj_dir="$(dirname "$cfg")"
  echo "check:elyx — diagnostics in ${proj_dir}"
  if ! (cd "$proj_dir" && elyx diagnostics); then
    status=1
  fi
done

exit "$status"
