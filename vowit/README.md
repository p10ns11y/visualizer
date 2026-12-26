# vowit keyring

Repo anchor for advisory `vowit verify --keyring vowit/keyring.json`.

`keyring.json` is a JSON array of public signing bundles (`sign.pub.json` objects). Each object has `alg_id`, `ed25519_pk_b64`, and `mldsa65_pk_b64`. This file holds public keys only. It never holds private keys, KEM secrets, or GPG material.

Phase 1 of `vowit` in `thecuriousts/ensembly` uses ephemeral test keys only (`crates/vowit` has `publish = false`). Persistent per-machine keys are not issued yet, so this keyring stays `[]`. An unsigned commit, a missing `refs/notes/vowit` note, or a note whose `sign_key_id` is absent from this array reports `HOLD` (`missing_note` or `unknown_key`).

Advisory CI runs `vowit verify --commit HEAD --keyring vowit/keyring.json --mode hold`. `hold` prints JSON and exits `0` for `PASS`, `HOLD`, and `FAIL`.

Fleet Desk enrolls a public bundle here only after persistent keys exist. Coding workers never write this file with attestation keys and never self-attest a pull request.
