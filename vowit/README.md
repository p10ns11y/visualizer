# vowit keyring

Repo anchor for advisory `vowit verify --keyring vowit/keyring.json`.

`keyring.json` is a JSON array of public signing bundles (`sign.pub.json` objects). Each object has `alg_id`, `ed25519_pk_b64`, and `mldsa65_pk_b64`. This file holds public keys only. It never holds private keys, KEM secrets, or GPG material.

## Enrolled reviewer keys

Two reviewer signing bundles are enrolled:

| Machine alias | `sign_key_id`      | Private key stays on                                           |
| ------------- | ------------------ | -------------------------------------------------------------- |
| `mac-mini`    | `d62e94d3f6349f7c` | `mac-mini`, in `~/.config/vowit/mac-mini-reviewer-1/` (`0600`) |
| `laptop-1`    | `0489337110956503` | `laptop-1`, in `~/.config/vowit/laptop-1-reviewer-1/` (`0600`) |

`vowit` derives `sign_key_id` from the public bundle (the first 16 hex characters of its SHA-256), and a keyring entry cannot carry a label, so this table maps each id to its machine alias. The private signing key and the KEM private key never leave the machine that generated them.

An unsigned commit, a missing `refs/notes/vowit` note, or a note whose `sign_key_id` is absent from this array reports `HOLD` (`missing_note` or `unknown_key`). A commit whose note is signed by an enrolled key, and whose `Provenance-Receipt: vowit:v1:<receipt_id>` trailer matches the note, verifies as `PASS`.

Advisory CI runs `vowit verify --commit HEAD --keyring vowit/keyring.json --mode hold`. `hold` prints JSON and exits `0` for `PASS`, `HOLD`, and `FAIL`.

Only Fleet Desk signs a commit with `vowit`, after independent review passes, from `mac-mini` or `laptop-1`. Coding workers never write this file with attestation keys and never self-attest a pull request.
