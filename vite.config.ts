import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    printWidth: 120,
    ignorePatterns: [
      "**/dist/**",
      "pnpm-lock.yaml",
      "packages/sdk/catalog.json",
      "apps/web/src/components/ui/**",
      "apps/web/src/features/board/data/**",
      "scripts/vendor/**",
      "docs/spikes/*.proof.json",
    ],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/node_modules/**", "scripts/**", "tests/**"],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "ui", specifier: "./scripts/oxlint-ui-rules.mjs" },
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-non-null-assertion": "error",
    },
    overrides: [
      {
        files: ["apps/web/src/**/*.tsx"],
        rules: {
          "ui/no-raw-html-controls": "error",
          "ui/no-arbitrary-tailwind": "error",
          "ui/no-child-margins": "error",
        },
      },
      {
        files: ["apps/web/src/**/*.ts", "apps/web/src/**/*.tsx"],
        rules: {
          "ui/no-direct-ui-sdk": "error",
        },
      },
      {
        files: ["apps/web/src/components/ui/**", "apps/web/src/ui/**"],
        rules: {
          "ui/no-raw-html-controls": "off",
          "ui/no-direct-ui-sdk": "off",
        },
      },
      {
        files: ["apps/web/src/components/ui/**"],
        rules: {
          "ui/no-arbitrary-tailwind": "off",
          "ui/no-child-margins": "off",
        },
      },
      {
        files: ["apps/web/src/**/*.test.*"],
        rules: {
          "ui/no-raw-html-controls": "off",
          "ui/no-direct-ui-sdk": "off",
        },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["apps/web", "packages/sdk", "packages/runner", "packages/cli"],
  },
});
