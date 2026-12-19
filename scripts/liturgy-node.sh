#!/usr/bin/env bash
# Shared Node flags for Liturgy Guard proofs.
liturgy_node() {
  node --experimental-strip-types --import "${LITURGY_ROOT}/scripts/liturgy-register.mjs" "$@"
}
