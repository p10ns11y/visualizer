#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
if [[ ! -d tests/mbt ]] || [[ ! -d tests/pbt ]]; then
  echo "missing tests/mbt or tests/pbt" >&2
  exit 1
fi
LITURGY_ROOT="$root"
# shellcheck source=scripts/liturgy-node.sh
source "$root/scripts/liturgy-node.sh"
liturgy_node scripts/liturgy-drift.mjs
