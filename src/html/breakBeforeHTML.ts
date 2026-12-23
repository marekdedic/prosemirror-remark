import type { Break, Nodes } from "mdast";

import { defaultHandlers, type Handle } from "mdast-util-to-markdown";

import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { htmlKind } from "./htmlKind";

// A line ending before inline HTML that can interrupt a paragraph (any kind
// but 7) is replaced with a space by mdast-util-to-markdown, but a hard
// break's `\` is left, which then shows as text. At the start of a line (after
// another break, or at the start of a heading), a space doesn't stop an HTML
// block, but a character reference does.
const hardBreak: Handle = (node: Break, parent, state, info) => {
  const siblings: ReadonlyArray<Nodes> = parent?.children ?? [];
  const index = siblings.indexOf(node) + 1;
  if (
    index < siblings.length &&
    siblings[index].type === "html" &&
    htmlKind(siblings[index].value) !== 7
  ) {
    if (/[\t ]$/u.test(info.before)) {
      return "";
    }
    return /[^\n\r]$/u.test(info.before) ? " " : "&#x20;";
  }
  return defaultHandlers.break(node, parent, state, info);
};

// A single function, so that unified registers it once.
export const breakBeforeHTML = buildUnifiedExtension(
  [],
  [],
  [{ handlers: { break: hardBreak } }],
);
