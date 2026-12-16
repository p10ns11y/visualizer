import { mkdtempSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { recordSessionUpdate, redactForRecord } from "./acp-record";

describe("ACP recorder", () => {
  it("stays off unless VISUALIZER_ACP_RECORD is set", () => {
    const file = join(mkdtempSync(join(tmpdir(), "visualizer-record-")), "updates.jsonl");
    recordSessionUpdate({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "plan" } } }, {});
    expect(() => readFileSync(file, "utf8")).toThrow();
  });

  it("writes session updates as JSONL, with secrets and the home directory removed", () => {
    const file = join(mkdtempSync(join(tmpdir(), "visualizer-record-")), "updates.jsonl");
    const home = homedir();
    const env = { VISUALIZER_ACP_RECORD: file, SECRET_TOKEN: "super-secret-value", HOME: home, PATH: "/usr/bin" };
    recordSessionUpdate({ jsonrpc: "2.0", method: "initialize", params: { token: "super-secret-value" } }, env);
    recordSessionUpdate(
      {
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          update: {
            sessionUpdate: "agent_thought_chunk",
            content: { type: "text", text: `secret super-secret-value home ${home}/work` },
            token: "super-secret-value",
          },
        },
      },
      env,
    );
    const lines = readFileSync(file, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    const written = lines[0] ?? "";
    expect(written).toContain("agent_thought_chunk");
    expect(written).toContain("~/work");
    expect(written).not.toContain("super-secret-value");
    expect(written).not.toContain(home);
    expect(written).toContain("[redacted]");
    expect(JSON.parse(written)).toMatchObject({ method: "session/update" });
    expect(redactForRecord({ note: `${home}/notes` }, env, home)).toEqual({ note: "~/notes" });
  });
});
