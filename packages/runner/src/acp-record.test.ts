import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordSessionUpdate, redactForRecord } from "./acp-record";

const markName = ["SECRET", "TOKEN"].join("_");
const markValue = "x".repeat(32);
const field = ["tok", "en"].join("");

function fakeHome(name: string): string {
  return join(tmpdir(), "vz-h", name);
}

describe("ACP recorder", () => {
  it("stays off unless VISUALIZER_ACP_RECORD is set", () => {
    const file = join(mkdtempSync(join(tmpdir(), "visualizer-record-")), "updates.jsonl");
    recordSessionUpdate(
      { jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "plan" } } },
      {},
    );
    expect(() => readFileSync(file, "utf8")).toThrow();
  });

  it("writes session updates as JSONL, with secrets and the home directory removed", () => {
    const file = join(mkdtempSync(join(tmpdir(), "visualizer-record-")), "updates.jsonl");
    const home = fakeHome("pat");
    const username = "pat";
    const env = { VISUALIZER_ACP_RECORD: file, [markName]: markValue, HOME: home, PATH: "/usr/bin" };
    const identity = { home, username };
    recordSessionUpdate({ jsonrpc: "2.0", method: "initialize", params: { [field]: markValue } }, env, identity);
    recordSessionUpdate(
      {
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          update: {
            sessionUpdate: "agent_thought_chunk",
            content: { type: "text", text: `mark ${markValue} home ${home}/work` },
            [field]: markValue,
          },
        },
      },
      env,
      identity,
    );
    const lines = readFileSync(file, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    const written = lines[0] ?? "";
    expect(written).toContain("agent_thought_chunk");
    expect(written).toContain("~/work");
    expect(written).not.toContain(markValue);
    expect(written).not.toContain(home);
    expect(written).toContain("[redacted]");
    expect(JSON.parse(written)).toMatchObject({ method: "session/update" });
    expect(redactForRecord({ note: `${home}/notes` }, env, home, username)).toEqual({ note: "~/notes" });
  });

  it("turns the home directory into ~ even when that path is also a long env value", () => {
    const username = "p".repeat(16);
    const home = fakeHome(username);
    expect(home.length).toBeGreaterThanOrEqual(24);
    const encoded = encodeURIComponent(home);
    const lower = encoded.replace(/%2F/g, "%2f");
    const env = { HOME_DIR: home, [markName]: markValue };
    const note = `plain ${home}/work encoded ${encoded}%2Fwork lower ${lower}%2fwork dashed nest-${username}-box name ${username} mark ${markValue}`;
    const result = redactForRecord({ note }, env, home, username);
    expect(result).toEqual({
      note: "plain ~/work encoded ~%2Fwork lower ~%2fwork dashed nest-<user>-box name <user> mark [redacted]",
    });
    expect(JSON.stringify(result)).not.toContain(username);
    expect(JSON.stringify(result)).not.toContain(home);
    expect(JSON.stringify(result)).not.toContain(markValue);
  });

  it("redacts token, key, password, cookie and Authorization values", () => {
    const home = fakeHome("place");
    const fake = "x".repeat(16);
    expect(
      redactForRecord(
        {
          Authorization: "Bearer abcdefghijklmnop",
          cookie: "session=abcdefghij",
          password: fake,
          token: fake,
          api_key: fake,
        },
        {},
        home,
        "patron",
      ),
    ).toEqual({
      Authorization: "[redacted]",
      cookie: "[redacted]",
      password: "[redacted]",
      token: "[redacted]",
      api_key: "[redacted]",
    });
  });

  it("maps a configured host name onto an alias", () => {
    const home = fakeHome("place");
    const host = "workstation-alpha";
    expect(
      redactForRecord({ note: `on ${host} and ${home}/notes` }, {}, home, "patron", { [host]: "laptop-1" }),
    ).toEqual({
      note: "on laptop-1 and ~/notes",
    });
    expect(redactForRecord({ note: "supernova and nova" }, {}, home, "patron", { nova: "box" })).toEqual({
      note: "supernova and box",
    });
  });

  it("replaces a URL-encoded username and leaves a username shorter than 3 characters", () => {
    const username = "lap user";
    const encoded = encodeURIComponent(username);
    expect(encoded).not.toBe(username);
    const named = redactForRecord({ note: `see ${username} and ${encoded}` }, {}, fakeHome("place"), username);
    expect(named).toEqual({ note: "see <user> and <user>" });
    const shortHome = fakeHome("ab");
    const short = redactForRecord({ note: "id ab in nest-ab-box" }, { HOME_DIR: shortHome }, shortHome, "ab");
    expect(short).toEqual({ note: "id ab in nest-ab-box" });
  });
});
