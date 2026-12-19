import { parseOp } from "../packages/sdk/src/ops.ts";
import { restoreSession } from "../packages/sdk/src/session.ts";
import { ADMIT_BYTE_CAP, admitAction, admitJson, admitSurface } from "../packages/sdk/src/surface-actions.ts";
import { validateSurface } from "../packages/sdk/src/surfaces.ts";
import { checkRequest } from "../packages/runner/src/guard.ts";

const encoder = new TextEncoder();
const failures = [];

function expect(name, ok) {
  if (!ok) failures.push(name);
}

expect("surface null", validateSurface(null).ok === false);
expect("surface empty object", validateSurface({}).ok === false);
expect(
  "surface unknown component",
  validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: "s",
    rootId: "root",
    nodes: [{ id: "root", component: "Nope", props: {} }],
  }).ok === false,
);
expect("op unknown", parseOp("nope", {}).ok === false);
expect("op empty prompt", parseOp("prompt", { text: "" }).ok === false);
expect("session null", restoreSession(null) === undefined);
expect("session wrong version", restoreSession({ version: 99 }) === undefined);
expect("host missing", checkRequest({ method: "GET" }, 4317).ok === false);
expect(
  "cross-site write",
  checkRequest(
    { method: "POST", host: "localhost:4317", fetchSite: "cross-site", contentType: "application/json" },
    4317,
  ).ok === false,
);

const junk = await admitJson(encoder.encode("]"), () => ({ ok: true, value: null }));
expect("admitJson junk", junk.ok === false);
const huge = await admitJson(new Uint8Array(ADMIT_BYTE_CAP + 1), () => ({ ok: true, value: null }));
expect("admitJson oversize", huge.ok === false);
const badSurface = await admitSurface({ type: "nope" });
expect("admitSurface junk", badSurface.ok === false);
const badAction = await admitAction(encoder.encode("{}"));
expect("admitAction junk", badAction.ok === false);

if (failures.length > 0) {
  console.error(`rc failures: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("rc malformed-input checks passed");
