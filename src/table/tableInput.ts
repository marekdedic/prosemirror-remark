import type { InputRule } from "prosemirror-inputrules";

import {
  Fragment,
  type Node as ProseMirrorNode,
  type Schema,
} from "prosemirror-model";
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { EnterInputRule } from "prosemirror-unified";

import { includesCodeMark } from "../utils/hasCodeMark";
import { isAtEndOfTextblock } from "../utils/isAtEndOfTextblock";
import { buildTable } from "./buildTable";
import { ensureEdgeParagraphs } from "./tableNormalize";

// `Enter` at the end of a paragraph that is a single line `| a | b |` replaces
// it with a table with those header cells and an empty body row. Not limited to
// text outside inline code, as `inCodeMark: false` would skip any line with
// inline code: pipes in code are left out when splitting instead. Text input
// ending in a line break runs it too, but the paragraph doesn't have the rest
// of the text yet, so only the line break itself applies.
export function tableInputRule(): InputRule {
  return new EnterInputRule(
    /^\s*\|.*\|\s*\n$/u,
    (state, _, start, end, text) =>
      text === "\n" ? replaceParagraphWithTable(state, start, end) : null,
  );
}

// Leaves out the characters at `skipped`, which has to be in ascending order
function cutWithout(
  content: Fragment,
  from: number,
  to: number,
  skipped: Array<number>,
): Fragment {
  let result = Fragment.empty;
  let start = from;
  for (const position of skipped) {
    if (position >= from && position < to) {
      result = result.append(content.cut(start, position));
      start = position + 1;
    }
  }
  return result.append(content.cut(start, to));
}

function headerCells(paragraph: ProseMirrorNode): Array<Fragment> | null {
  const { content } = paragraph;
  if (paragraph.children.some((child) => child.type.name === "hard_break")) {
    return null;
  }
  const pipes: Array<number> = [];
  const escapes: Array<number> = [];
  paragraph.forEach((child, offset) => {
    if (child.isText && !isCode(child)) {
      // An escaped backslash doesn't escape a pipe after it
      const regex = /\\[\\|]|\|/gu;
      const text = child.text ?? "";
      for (
        let match = regex.exec(text);
        match !== null;
        match = regex.exec(text)
      ) {
        if (match[0] === "|") {
          pipes.push(offset + match.index);
        } else if (match[0] === "\\|") {
          escapes.push(offset + match.index);
        }
      }
    }
  });
  if (
    pipes.length < 2 ||
    !isWhitespace(content.cut(0, pipes[0])) ||
    !isWhitespace(content.cut(pipes[pipes.length - 1] + 1))
  ) {
    return null;
  }
  return pipes
    .slice(1)
    .map((pipe, index) =>
      trim(
        paragraph.type.schema,
        cutWithout(content, pipes[index] + 1, pipe, escapes),
      ),
    );
}

function isCode(node: ProseMirrorNode): boolean {
  return includesCodeMark(node.marks);
}

// Whitespace in inline code is content, not space around the line
function isWhitespace(fragment: Fragment): boolean {
  return fragment.content.every(
    (node) => node.isText && !isCode(node) && (node.text ?? "").trim() === "",
  );
}

function replaceParagraphWithTable(
  state: EditorState,
  start: number,
  end: number,
): Transaction | null {
  const $start = state.doc.resolve(start);
  const paragraph = $start.parent;
  if (
    paragraph.type !== state.schema.nodes["paragraph"] ||
    $start.parentOffset !== 0 ||
    !isAtEndOfTextblock(state, end)
  ) {
    return null;
  }
  const cells = headerCells(paragraph);
  const index = $start.index(-1);
  if (
    cells === null ||
    !$start
      .node(-1)
      .canReplaceWith(index, index + 1, state.schema.nodes["table"])
  ) {
    return null;
  }
  const table = buildTable(
    state.schema,
    [cells.map((content) => ({ content })), []],
    cells.length,
  );
  const tablePos = $start.before();
  const tr = state.tr.replaceWith(tablePos, $start.after(), table);
  tr.setSelection(
    TextSelection.create(tr.doc, tablePos + table.child(0).nodeSize + 3),
  );
  // Normalisation would add them in a transaction of its own, after which
  // `undoInputRule` no longer applies
  ensureEdgeParagraphs(tr);
  return tr.scrollIntoView();
}

// Leaves out whitespace at the fragment's start and end, except in inline code,
// whose whitespace is its content
function trim(schema: Schema, fragment: Fragment): Fragment {
  const nodes = [...fragment.content];
  const trimText = (
    index: number,
    replace: (text: string) => string,
  ): boolean => {
    const node = nodes[index];
    if (!node.isText || isCode(node)) {
      return false;
    }
    const text = replace(node.text ?? "");
    if (text === "") {
      nodes.splice(index, 1);
      return true;
    }
    nodes[index] = schema.text(text, node.marks);
    return false;
  };
  while (nodes.length > 0 && trimText(0, (text) => text.trimStart()));
  while (
    nodes.length > 0 &&
    trimText(nodes.length - 1, (text) => text.trimEnd())
  );
  return Fragment.from(nodes);
}
