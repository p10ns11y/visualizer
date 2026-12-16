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

  it("turns the home directory into ~ even when that path is also a long env value", () => {
    const home = "/home/visualizer-username";
    const username = "visualizer-username";
    const encoded = encodeURIComponent(home);
    const lower = encoded.replace(/%2F/g, "%2f");
    const env = { HOME_DIR: home, SECRET_TOKEN: "super-secret-value" };
    const note = `plain ${home}/work encoded ${encoded}%2Fwork lower ${lower}%2fwork dashed home-${username}-cache name ${username} token super-secret-value`;
    const result = redactForRecord({ note }, env, home, username);
    expect(result).toEqual({
      note: "plain ~/work encoded ~%2Fwork lower ~%2fwork dashed home-<user>-cache name <user> token [redacted]",
    });
    expect(JSON.stringify(result)).not.toContain(username);
    expect(JSON.stringify(result)).not.toContain(home);
  });

  it("replaces a URL-encoded username and leaves a username shorter than 3 characters", () => {
    const username = "lap user";
    const encoded = encodeURIComponent(username);
    expect(encoded).not.toBe(username);
    const named = redactForRecord({ note: `see ${username} and ${encoded}` }, {}, "/tmp/place", username);
    expect(named).toEqual({ note: "see <user> and <user>" });
    const short = redactForRecord({ note: "id ab in home-ab-cache" }, { HOME_DIR: "/tmp/ab" }, "/tmp/ab", "ab");
    expect(short).toEqual({ note: "id ab in home-ab-cache" });
  });
});
