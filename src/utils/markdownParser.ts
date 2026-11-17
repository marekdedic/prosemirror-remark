import type { Root } from "mdast";

import { gfmAutolinkLiteralFromMarkdown } from "mdast-util-gfm-autolink-literal";
import { gfmAutolinkLiteral } from "micromark-extension-gfm-autolink-literal";
import remarkParse from "remark-parse";
import { type Processor, unified } from "unified";

let parser: Processor<Root> | undefined = undefined;
let autolinkLiteralParser: Processor<Root> | undefined = undefined;
let inlineParser: Processor<Root> | undefined = undefined;
let inlineAutolinkLiteralParser: Processor<Root> | undefined = undefined;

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

// A CommonMark parser that also reads GFM autolink literals
export function markdownAutolinkLiteralParser(): Processor<Root> {
  autolinkLiteralParser ??= unified()
    .use(remarkParse)
    .data({
      fromMarkdownExtensions: [gfmAutolinkLiteralFromMarkdown()],
      micromarkExtensions: [gfmAutolinkLiteral()],
    });
  return autolinkLiteralParser;
}

// As markdownInlineParser, but also reading GFM autolink literals
export function markdownInlineAutolinkLiteralParser(): Processor<Root> {
  inlineAutolinkLiteralParser ??= unified()
    .use(remarkParse)
    .data({
      fromMarkdownExtensions: [gfmAutolinkLiteralFromMarkdown()],
      micromarkExtensions: [
        gfmAutolinkLiteral(),
        { disable: { null: blockConstructs } },
      ],
    });
  return inlineAutolinkLiteralParser;
}

// Reads text as a textblock's content: no line of it starts a block
export function markdownInlineParser(): Processor<Root> {
  inlineParser ??= unified()
    .use(remarkParse)
    .data({ micromarkExtensions: [{ disable: { null: blockConstructs } }] });
  return inlineParser;
}

// A CommonMark parser for reading text as Markdown outside the editor's own
// conversion, such as in input rules
export function markdownParser(): Processor<Root> {
  parser ??= unified().use(remarkParse);
  return parser;
}
