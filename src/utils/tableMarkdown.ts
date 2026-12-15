import type { Html, InlineCode, Link, Nodes, Parents, Text } from "mdast";

import {
  defaultHandlers,
  type Handle,
  type Info,
  type State,
  type Options as ToMarkdownExtension,
} from "mdast-util-to-markdown";

import { lineEnding, lineEndingGlobal } from "./lineEnding";

// Writes what mdast-util-gfm-table leaves in a form that isn't read back as the
// same cell. Comes after `gfmTableToMarkdown`, whose `inlineCode` it replaces.
export const tableCellToMarkdown: ToMarkdownExtension = {
  handlers: {
    html: ((node: Html, _parent, state) =>
      isInCell(state)
        ? node.value
            .replace(/\|/gu, "&#124;")
            .split(lineEnding)
            .map((line) => line.trim())
            .join(" ")
        : defaultHandlers.html(node)) as Handle,
    inlineCode: ((node: InlineCode, parent, state, info) => {
      if (!isInCell(state)) {
        return defaultHandlers.inlineCode(node, parent, state);
      }
      const value = node.value.replace(lineEndingGlobal, " ");
      // The backslash escaping the pipe would itself be escaped by an odd
      // number of backslashes before it, and end the cell
      return /(?<!\\)(?:\\\\)*\\\|/u.test(value)
        ? cellText(value, node, parent, state, info)
        : defaultHandlers
            .inlineCode({ ...node, value }, parent, state)
            .replace(/\|/gu, "\\|");
    }) as Handle,
    // In an autolink, the backslash escaping a pipe would be a part of the URL
    link: ((node: Link, parent, state, info) =>
      defaultHandlers.link(
        node,
        parent,
        isInCell(state) && node.url.includes("|")
          ? { ...state, options: { ...state.options, resourceLink: true } }
          : state,
        info,
      )) as Handle,
    text: ((node: Text, parent, state, info) =>
      isInCell(state)
        ? cellText(node.value, node, parent, state, info)
        : defaultHandlers.text(node, parent, state, info)) as Handle,
  },
};

// Whitespace at a cell's edge is padding, unless it's a character reference
function cellText(
  value: string,
  node: Nodes,
  parent: Parents | undefined,
  state: State,
  info: Info,
): string {
  if (parent?.type !== "tableCell") {
    return state.safe(value, info);
  }
  const siblings: ReadonlyArray<Nodes> = parent.children;
  const trailing =
    siblings[siblings.length - 1] === node && /[\t ]$/u.test(value)
      ? characterReference(value.slice(-1))
      : "";
  // `after` makes it escape a backslash that would escape the reference
  const text =
    trailing === ""
      ? state.safe(value, info)
      : state.safe(value.slice(0, -1), { ...info, after: trailing });
  return (
    (siblings[0] === node
      ? text.replace(/^[\t ]/u, characterReference)
      : text) + trailing
  );
}

function characterReference(character: string): string {
  return character === "\t" ? "&#x9;" : "&#x20;";
}

function isInCell(state: State): boolean {
  return state.stack.includes("tableCell");
}
