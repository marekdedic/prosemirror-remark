/// <reference types="vitest/config" />

import webpackStats from "rollup-plugin-webpack-stats";
import dts from "unplugin-dts/vite";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: "src/index",
      formats: ["es", "cjs"],
    },
    minify: false,
    rolldownOptions: {
      external: [
        "prosemirror-commands",
        "prosemirror-history",
        "prosemirror-inputrules",
        "prosemirror-model",
        "prosemirror-schema-list",
        "prosemirror-state",
        "prosemirror-tables",
        "prosemirror-transform",
        "prosemirror-unified",
        "prosemirror-view",
        "remark-parse",
        "remark-stringify",
        "unified",
      ],
    },
    // Matches `micromark` (used by `remark-parse`), which ships ES2018.
    target: "es2018",
  },
  plugins: [
    dts({ bundleTypes: true, include: ["src"] }),
    webpackStats({ fileName: "webpack-stats.json" }),
  ],
  test: {
    coverage: {
      exclude: ["tests/**"],
    },
    css: { include: [/style\/style\.css/u] },
    environment: "jsdom",
    restoreMocks: true,
    setupFiles: ["vitest-prosemirror/setup", "./tests/utils/matchers.ts"],
  },
});
