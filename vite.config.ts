import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    printWidth: 120,
    ignorePatterns: ["**/dist/**", "pnpm-lock.yaml", "packages/sdk/catalog.json", "apps/web/src/components/ui/**"],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/node_modules/**", "scripts/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-non-null-assertion": "error",
    },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["apps/web", "packages/sdk", "packages/runner", "packages/cli"],
  },
  run: {
    tasks: {
      build: {
        command: "pnpm --filter @p10ns11y/web build && pnpm --filter @p10ns11y/visualizer build",
        cache: { input: [{ auto: true }, "!**/dist/**"] },
      },
      check: {
        command: "vp check && vp test && pnpm test:mbt && pnpm verify:formal",
      },
      test: {
        command: "vp test",
      },
    },
  },
});
