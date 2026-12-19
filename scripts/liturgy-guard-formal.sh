#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
if [[ ! -f docs/invariants.md ]]; then
  echo "missing docs/invariants.md" >&2
  exit 1
fi
if [[ ! -s docs/invariants.md ]]; then
  echo "empty docs/invariants.md" >&2
  exit 1
fi
LITURGY_ROOT="$root"
# shellcheck source=scripts/liturgy-node.sh
source "$root/scripts/liturgy-node.sh"
liturgy_node scripts/liturgy-formal.mjs
if [[ -f scripts/verify-formal.ts ]]; then
  pnpm verify:formal
fi
