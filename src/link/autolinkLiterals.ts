import type { Root } from "mdast";
import type { MarkType } from "prosemirror-model";

import { gfmAutolinkLiteralFromMarkdown } from "mdast-util-gfm-autolink-literal";
import {
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from "prosemirror-state";

import { includesCodeMark } from "../utils/hasCodeMark";

interface AutolinkLiteral {
  from: number;
  href: string;
  to: number;
}

const autolinkLiteralsKey = new PluginKey("prosemirrorRemarkAutolinkLiterals");

// Only marks the state as one whose Markdown is read with GFM autolink literals
export function autolinkLiteralsPlugin(): Plugin {
  return new Plugin({ key: autolinkLiteralsKey });
}

export function hasAutolinkLiterals(state: EditorState): boolean {
  return autolinkLiteralsKey.get(state) !== undefined;
}

// Links what overlaps the range and would be read back as an autolink literal.
// No escape prevents that: like GitHub in files, the parser looks for literals
// in the text once its escapes are resolved.
export function linkAutolinkLiterals(
  tr: Transaction,
  from: number,
  to: number,
  type: MarkType,
): void {
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (
      !node.isText ||
      includesCodeMark(node.marks) ||
      type.isInSet(node.marks) !== undefined
    ) {
      return;
    }
    for (const literal of findLiterals(node.text ?? "")) {
      const start = pos + literal.from;
      const end = pos + literal.to;
      if (start < to && end > from) {
        tr.addMark(start, end, type.create({ href: literal.href }));
      }
    }
  });
}

// Offsets are into the text
function findLiterals(text: string): Array<AutolinkLiteral> {
  const tree: Root = {
    children: [
      { children: [{ type: "text", value: text }], type: "paragraph" },
    ],
    type: "root",
  };
  for (const transform of gfmAutolinkLiteralFromMarkdown().transforms ?? []) {
    transform(tree);
  }
  const literals: Array<AutolinkLiteral> = [];
  const [paragraph] = tree.children;
  let offset = 0;
  for (const node of paragraph.type === "paragraph" ? paragraph.children : []) {
    const from = offset;
    if (node.type === "text") {
      offset += node.value.length;
    } else if (node.type === "link") {
      for (const child of node.children) {
        offset += child.type === "text" ? child.value.length : 0;
      }
      literals.push({ from, href: node.url, to: offset });
    }
  }
  return literals;
}
