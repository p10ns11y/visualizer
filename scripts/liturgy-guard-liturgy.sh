#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
LITURGY_ROOT="$root"
# shellcheck source=scripts/liturgy-node.sh
source "$root/scripts/liturgy-node.sh"
liturgy_node scripts/liturgy-check.mjs
liturgy_node scripts/liturgy-misses.mjs
