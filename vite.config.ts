/// <reference types="vitest/config" />

import webpackStats from "rollup-plugin-webpack-stats";
import dts from "unplugin-dts/vite";
import { defineConfig, type Plugin, type Rolldown } from "vite";

/**
 * Makes the CommonJS build use the default export of external ESM-only packages.
 *
 * Because of `"type": "module"` in our `package.json`, rolldown takes the whole
 * required module for the default export, ignoring `__esModule`, which Node sets
 * when requiring an ES module. Without `packageJsonPath`, rolldown doesn't know
 * the type of our files and respects `__esModule`.
 */
const cjsDefaultImports = (): Plugin => ({
  apply: "build",
  enforce: "pre",
  name: "cjs-default-imports",
  async resolveId(
    source,
    importer,
    options,
  ): Promise<Rolldown.PartialResolvedId | null> {
    const resolved = await this.resolve(source, importer, {
      ...options,
      skipSelf: true,
    });
    if (resolved?.external !== false) {
      return resolved;
    }
    return {
      id: resolved.id,
      moduleSideEffects: resolved.moduleSideEffects,
    };
  },
});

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
    cjsDefaultImports(),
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
