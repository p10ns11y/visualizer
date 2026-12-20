import { createServer, request as httpRequest } from "node:http";
import { parseOp } from "../packages/sdk/src/ops.ts";
import { restoreSession } from "../packages/sdk/src/session.ts";
import { ADMIT_BYTE_CAP, admitAction, admitJson, admitSurface } from "../packages/sdk/src/surface-actions.ts";
import { validateSurface } from "../packages/sdk/src/surfaces.ts";
import { checkRequest } from "../packages/runner/src/guard.ts";
import { createRunnerRoutes } from "../packages/runner/src/server.ts";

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

function rawRequest({ port, method = "GET", path = "/runner/agents", headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const routes = createRunnerRoutes({}, () => {});
const server = createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  void routes.handle(req, res, path).then((handled) => {
    if (!handled) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
    }
  });
});

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("ephemeral server did not bind a TCP port");
  }
  const port = address.port;
  const localHost = `127.0.0.1:${port}`;

  const loopbackGet = await rawRequest({
    port,
    method: "GET",
    path: "/runner/agents",
    headers: { host: localHost },
  });
  expect(`http loopback GET 200 (got ${loopbackGet.status})`, loopbackGet.status === 200);

  const foreignHost = await rawRequest({
    port,
    method: "GET",
    path: "/runner/agents",
    headers: { host: `evil.example:${port}` },
  });
  expect(`http foreign Host 421 (got ${foreignHost.status})`, foreignHost.status === 421);

  const crossSitePost = await rawRequest({
    port,
    method: "POST",
    path: "/runner/start",
    headers: {
      host: localHost,
      "sec-fetch-site": "cross-site",
      "content-type": "application/json",
    },
    body: JSON.stringify({ agent: "mock" }),
  });
  expect(`http cross-site POST 403 (got ${crossSitePost.status})`, crossSitePost.status === 403);

  const crossOriginPost = await rawRequest({
    port,
    method: "POST",
    path: "/runner/start",
    headers: {
      host: localHost,
      origin: "http://evil.example",
      "content-type": "application/json",
    },
    body: JSON.stringify({ agent: "mock" }),
  });
  expect(`http cross-origin POST 403 (got ${crossOriginPost.status})`, crossOriginPost.status === 403);

  const nonJsonWrite = await rawRequest({
    port,
    method: "POST",
    path: "/runner/start",
    headers: {
      host: localHost,
      "content-type": "text/plain",
    },
    body: '{"agent":"mock"}',
  });
  expect(`http non-JSON POST 415 (got ${nonJsonWrite.status})`, nonJsonWrite.status === 415);

  const malformedJson = await rawRequest({
    port,
    method: "POST",
    path: "/runner/start",
    headers: {
      host: localHost,
      "content-type": "application/json",
    },
    body: "{",
  });
  expect(`http malformed JSON POST 400 (got ${malformedJson.status})`, malformedJson.status === 400);

  const oversizeAction = await rawRequest({
    port,
    method: "POST",
    path: "/runner/action",
    headers: {
      host: localHost,
      "content-type": "application/json",
    },
    body: JSON.stringify({ surfaceId: "s", pad: "x".repeat(ADMIT_BYTE_CAP + 1) }),
  });
  expect(`http oversize action POST 400 (got ${oversizeAction.status})`, oversizeAction.status === 400);
} finally {
  await new Promise((resolve) => server.close(() => resolve()));
  await routes.close();
}

if (failures.length > 0) {
  console.error(`rc failures: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("rc malformed-input and live loopback HTTP checks passed");
