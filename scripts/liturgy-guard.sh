#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

report_out="${LITURGY_REPORT_OUT:-}"
commit="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
layers_file=""
if [[ -n "$report_out" ]]; then
  layers_file="$(mktemp)"
  trap 'rm -f "$layers_file"' EXIT
fi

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

overall_status="pass"
for layer in bdd tdd mbt pbt liturgy mutate coverage crap formal rc drift; do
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
echo "liturgy guard passed"
