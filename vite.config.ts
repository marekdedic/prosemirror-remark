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
        "get-east-asian-width",
        "mdast-util-gfm-autolink-literal",
        "mdast-util-gfm-strikethrough",
        "mdast-util-gfm-table",
        "mdast-util-gfm-task-list-item",
        "mdast-util-to-markdown",
        "micromark-extension-gfm-autolink-literal",
        "micromark-extension-gfm-strikethrough",
        "micromark-extension-gfm-table",
        "micromark-extension-gfm-task-list-item",
        "micromark-util-html-tag-name",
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
