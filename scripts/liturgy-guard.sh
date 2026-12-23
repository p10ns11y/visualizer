#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

canonical_layers=(bdd tdd mbt pbt liturgy mutate coverage crap formal rc drift)
report_out="${LITURGY_REPORT_OUT:-}"
commit="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
warn_seconds="${LITURGY_WARN_SECONDS:-90}"
layers_file=""
if [[ -n "$report_out" ]]; then
  layers_file="$(mktemp)"
  trap 'rm -f "$layers_file"' EXIT
fi

is_canonical_layer() {
  local candidate="$1"
  local layer
  for layer in "${canonical_layers[@]}"; do
    if [[ "$layer" == "$candidate" ]]; then
      return 0
    fi
  done
  return 1
}

select_layers() {
  selected_layers=()
  if [[ -z "${LITURGY_LAYERS+x}" || -z "${LITURGY_LAYERS}" ]]; then
    selected_layers=("${canonical_layers[@]}")
    return 0
  fi

  local raw="${LITURGY_LAYERS}"
  local part
  local trimmed
  local -A seen=()
  IFS=',' read -ra requested <<< "$raw"
  if [[ ${#requested[@]} -eq 0 ]]; then
    echo "LITURGY_LAYERS is empty after parsing" >&2
    return 1
  fi
  for part in "${requested[@]}"; do
    trimmed="${part#"${part%%[![:space:]]*}"}"
    trimmed="${trimmed%"${trimmed##*[![:space:]]}"}"
    if [[ -z "$trimmed" ]]; then
      echo "LITURGY_LAYERS contains an empty layer name" >&2
      return 1
    fi
    if ! is_canonical_layer "$trimmed"; then
      echo "unknown liturgy layer: $trimmed" >&2
      return 1
    fi
    seen["$trimmed"]=1
  done

  local layer
  for layer in "${canonical_layers[@]}"; do
    if [[ -n "${seen[$layer]:-}" ]]; then
      selected_layers+=("$layer")
    fi
  done
}

write_report() {
  local overall_status="$1"
  if [[ -z "$report_out" ]]; then
    return 0
  fi
  node -e '
const fs = require("node:fs");
const path = require("node:path");
const [reportPath, commitSha, overall, layersPath] = process.argv.slice(1);
const lines = fs.readFileSync(layersPath, "utf8").split("\n").filter(Boolean);
const layers = lines.map((line) => JSON.parse(line));
const report = {
  schema_version: "liturgy-report.v1",
  repo: "p10ns11y/visualizer",
  commit: commitSha,
  status: overall,
  layers,
};
fs.mkdirSync(path.dirname(path.resolve(reportPath)), { recursive: true });
fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
' "$report_out" "$commit" "$overall_status" "$layers_file"
}

if ! select_layers; then
  exit 1
fi

run_started_ms="$(node -e 'console.log(Date.now())')"
overall_status="pass"
for layer in "${selected_layers[@]}"; do
  script="scripts/liturgy-guard-${layer}.sh"
  if [[ ! -f "$script" ]]; then
    echo "missing $script" >&2
    if [[ -n "$layers_file" ]]; then
      printf '{"name":"%s","status":"fail","duration_ms":0}\n' "$layer" >> "$layers_file"
    fi
    write_report "fail"
    exit 1
  fi
  if [[ ! -x "$script" ]]; then
    echo "not executable $script" >&2
    if [[ -n "$layers_file" ]]; then
      printf '{"name":"%s","status":"fail","duration_ms":0}\n' "$layer" >> "$layers_file"
    fi
    write_report "fail"
    exit 1
  fi

  start_ms=0
  if [[ -n "$layers_file" ]]; then
    start_ms="$(node -e 'console.log(Date.now())')"
  fi
  if bash "$script"; then
    layer_status="pass"
  else
    layer_status="fail"
    overall_status="fail"
  fi
  if [[ -n "$layers_file" ]]; then
    end_ms="$(node -e 'console.log(Date.now())')"
    duration_ms=$((end_ms - start_ms))
    printf '{"name":"%s","status":"%s","duration_ms":%d}\n' "$layer" "$layer_status" "$duration_ms" >> "$layers_file"
  fi
  if [[ "$layer_status" == "fail" ]]; then
    write_report "fail"
    exit 1
  fi
done

write_report "$overall_status"
run_elapsed_ms=$(( $(node -e 'console.log(Date.now())') - run_started_ms ))
warn_ms=$((warn_seconds * 1000))
ran_all_layers=0
if [[ ${#selected_layers[@]} -eq ${#canonical_layers[@]} ]]; then
  ran_all_layers=1
fi
if (( run_elapsed_ms > warn_ms )) && { [[ "$ran_all_layers" -eq 1 ]] || [[ "${GITHUB_ACTIONS:-}" == "true" ]]; }; then
  echo "::warning::liturgy-guard elapsed ${run_elapsed_ms}ms exceeds ${warn_seconds}s budget"
fi
echo "liturgy guard passed"
