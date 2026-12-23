import type { Root } from "mdast";

import { gfmAutolinkLiteralFromMarkdown } from "mdast-util-gfm-autolink-literal";
import { gfmAutolinkLiteral } from "micromark-extension-gfm-autolink-literal";
import remarkParse from "remark-parse";
import { type Processor, unified } from "unified";

// Disabled so that every line of the text is inline content
const blockConstructs = [
  "blockQuote",
  "codeFenced",
  "codeIndented",
  "definition",
  "headingAtx",
  "htmlFlow",
  "list",
  "setextUnderline",
  "thematicBreak",
];

// A CommonMark parser for reading text as Markdown outside the editor's own
// conversion, such as in input rules
export const markdownParser = lazyParser({});

// A CommonMark parser that also reads GFM autolink literals
export const markdownAutolinkLiteralParser = lazyParser({
  autolinkLiterals: true,
});

// Reads text as a textblock's content: no line of it starts a block
export const markdownInlineParser = lazyParser({ inline: true });

// As markdownInlineParser, but also reading GFM autolink literals
export const markdownInlineAutolinkLiteralParser = lazyParser({
  autolinkLiterals: true,
  inline: true,
});

function lazyParser({
  autolinkLiterals = false,
  inline = false,
}: {
  autolinkLiterals?: boolean;
  inline?: boolean;
}): () => Processor<Root> {
  let parser: Processor<Root> | undefined = undefined;
  return () => {
    parser ??= unified()
      .use(remarkParse)
      .data({
        fromMarkdownExtensions: autolinkLiterals
          ? [gfmAutolinkLiteralFromMarkdown()]
          : [],
        micromarkExtensions: [
          ...(autolinkLiterals ? [gfmAutolinkLiteral()] : []),
          ...(inline ? [{ disable: { null: blockConstructs } }] : []),
        ],
      });
    return parser;
  };
}
