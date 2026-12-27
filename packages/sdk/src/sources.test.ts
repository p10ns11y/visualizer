import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import {
  SOURCE_GROUPS,
  SOURCE_LOCALITIES,
  SOURCE_LOCALITY_LABEL,
  SOURCE_STATUS_WORDS,
  defaultSourceManifests,
  groupSourceManifests,
  validateSourceManifest,
} from "./sources";

describe("source manifests (IC-12, IC-14, IC-20)", () => {
  it("ships all four groups disabled and detection-only on first run", () => {
    const defaults = defaultSourceManifests();
    expect(defaults.length).toBeGreaterThanOrEqual(4);
    for (const manifest of defaults) {
      expect(manifest.enabled).toBe(false);
      expect(manifest.detectionOnly).toBe(true);
      expect(SOURCE_LOCALITIES).toContain(manifest.locality);
      expect(SOURCE_GROUPS).toContain(manifest.group);
      expect(SOURCE_STATUS_WORDS).toContain(manifest.status);
      expect(validateSourceManifest(manifest).ok).toBe(true);
    }
    expect(SOURCE_LOCALITY_LABEL).toEqual({
      local: "On this machine",
      cloud: "Cloud",
    });

    const grouped = groupSourceManifests(defaults);
    expect(grouped.map((g) => g.group)).toEqual([...SOURCE_GROUPS]);
    for (const bucket of grouped) {
      expect(bucket.items.length).toBeGreaterThan(0);
    }
  });

  it("rejects unknown secret fields and secret-shaped string payloads", () => {
    const [valid] = defaultSourceManifests();
    expect(valid).toBeDefined();
    if (!valid) return;
    fc.assert(
      fc.property(
        fc.constantFrom("token", "secret", "apiKey", "password", "authorization", "cookie"),
        fc.constantFrom(
          "Bearer abcdef1234",
          "sk-1234567890",
          "ghp_abcdefghij123456",
          "xai-abcdef12",
          "password=hunter2",
        ),
        (key, secretValue) => {
          const withExtraField = validateSourceManifest({ ...valid, [key]: secretValue });
          const withInlineSecret = validateSourceManifest({ ...valid, description: secretValue });
          const withCommandSecret = validateSourceManifest({ ...valid, command: `run ${secretValue}` });
          return !withExtraField.ok && !withInlineSecret.ok && !withCommandSecret.ok;
        },
      ),
    );
  });

  it("rejects status values that mix commands into the status word", () => {
    const [valid] = defaultSourceManifests();
    expect(valid).toBeDefined();
    if (!valid) return;
    fc.assert(
      fc.property(
        fc.constantFrom("Disabled --fix", "Detected | elyx", "elyx --version", "run-cmd", "Ready: npm run dev"),
        (badStatus) => {
          return validateSourceManifest({ ...valid, status: badStatus }).ok === false;
        },
      ),
    );
  });
});
