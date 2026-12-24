import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const commonMark = "# Heading\n\n**Bold** `code`\n\n---\n";
const gfm = `${commonMark}\n~~Strikethrough~~\n\n| a |\n| - |\n| b |\n`;

const checkBuild = (
  { ProseMirrorUnified },
  { GFMExtension, MarkdownExtension },
  { default: remarkStringify },
) => {
  // The customisation from docs/extending/customising.md
  class CustomisedExtension extends MarkdownExtension {
    unifiedInitializationHook(processor) {
      return super
        .unifiedInitializationHook(processor)
        .use(remarkStringify, { emphasis: "_" });
    }
  }

  for (const [extension, markdown] of [
    [new MarkdownExtension(), commonMark],
    [new GFMExtension(), gfm],
    [new CustomisedExtension(), `${commonMark}\n_Italic_\n`],
  ]) {
    const pmu = new ProseMirrorUnified([extension]);
    assert.equal(pmu.serialize(pmu.parse(markdown)), markdown);
  }
};

// The package is loaded by its own name, so that this goes through its `exports`.
checkBuild(
  await import("prosemirror-unified"),
  await import("prosemirror-remark"),
  await import("remark-stringify"),
);
checkBuild(
  require("prosemirror-unified"),
  require("prosemirror-remark"),
  require("remark-stringify"),
);
