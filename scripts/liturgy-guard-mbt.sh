#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
dir="tests/mbt"
if [[ ! -d "$dir" ]] || [[ -z "$(find "$dir" -type f \( -name '*.mjs' -o -name '*.js' -o -name '*.ts' \) | head -n 1)" ]]; then
  echo "missing tests in $dir" >&2
  exit 1
fi
LITURGY_ROOT="$root"
# shellcheck source=scripts/liturgy-node.sh
source "$root/scripts/liturgy-node.sh"
liturgy_node --test "$dir"/*.test.mjs
if [[ -f packages/sdk/src/board.mbt.test.ts ]]; then
  pnpm test:mbt
fi
