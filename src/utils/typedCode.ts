import type { Schema } from "prosemirror-model";

import { hasCodeMarkType } from "./hasCodeMark";

// Punctuation like the characters it stands for, but never a delimiter
export const placeholder = "\u00a7";

// A run of backticks and what follows it up to the closing run or, if there is
// none yet, the end. InlineCodeExtension also decides so which runs can open
// inline code, and doesn't allow inline nodes (U+FFFC) in it. Text after a fence
// at the start is prose, see codeBlockInput.ts.
const typedCode =
  // eslint-disable-next-line regexp/no-super-linear-move -- Runs only on typed input, over a single textblock
  /(?<!`|(?<!\\)(?:\\\\)*\\|^ {0,3}(?=`{3}))(?<delimiter>`+)(?!`)(?<content>[^\ufffc]*?)(?<closing>(?<!`)\k<delimiter>(?!`)|$)/gu;

// Replaces the content of inline code that is still being typed, keeping the
// length of the text. Text that already has a code mark can't contain backticks.
export function maskTypedCode(schema: Schema, text: string): string {
  if (!hasCodeMarkType(schema)) {
    return text;
  }
  return text.replace(
    typedCode,
    (_match, delimiter: string, content: string, closing: string) =>
      `${delimiter}${placeholder.repeat(content.length)}${closing}`,
  );
}
