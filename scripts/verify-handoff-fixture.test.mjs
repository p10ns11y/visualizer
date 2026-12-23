import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { hashMaterial, readFixture, sha256, validateHandoff, verifyFixture } from "./verify-handoff-fixture.mjs";

describe("handoff fixture", () => {
  it("matches the committed SHA-256 and parses the real contract", () => {
    const result = verifyFixture();
    assert.equal(result.actual, result.expected);
    assert.equal(result.handoff.template, "website");
    assert.equal(result.handoff.answers.who, "public");
    assert.equal(sha256(hashMaterial(result.handoff)), result.expected);
  });

  it("rejects a fixture whose digest does not match", () => {
    const dir = mkdtempSync(join(tmpdir(), "handoff-fixture-"));
    const fixture = join(dir, "neutral.json");
    const digest = join(dir, "neutral.sha256");
    const current = readFixture();
    writeFileSync(fixture, `${JSON.stringify(current.handoff)}\n`);
    writeFileSync(digest, `${"0".repeat(64)}\n`);
    assert.throws(() => verifyFixture(fixture, digest), /SHA-256 mismatch/);
  });

  it("rejects a payload that is not a handoff", () => {
    assert.throws(() => validateHandoff({ model: "unset" }), /template/);
  });
});
