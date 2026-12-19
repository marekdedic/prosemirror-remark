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

import { buildTable } from "./buildTable";
import { isCodeMarkType } from "./hasCodeMark";
import { isAtEndOfTextblock } from "./isAtEndOfTextblock";

// `Enter` at the end of a paragraph that is a single line `| a | b |` replaces
// it with a table with those header cells and an empty body row. Not limited to
// text outside inline code, as `inCodeMark: false` would skip any line with
// inline code: pipes in code are left out when splitting instead.
export function tableInputRule(): InputRule {
  return new EnterInputRule(/^\s*\|.*\|\s*\n$/u, (state, _, start, end) =>
    replaceParagraphWithTable(state, start, end),
  );
}

function headerCells(paragraph: ProseMirrorNode): Array<Fragment> | null {
  const { content } = paragraph;
  // One character per position, so that offsets in it are positions too
  const line = paragraph.textBetween(0, content.size, "", "\ufffc");
  if (
    line.length !== content.size ||
    paragraph.children.some((child) => child.type.name === "hard_break")
  ) {
    return null;
  }
  const pipes: Array<number> = [];
  paragraph.forEach((child, offset) => {
    if (
      child.isText &&
      !child.marks.some((mark) => isCodeMarkType(mark.type))
    ) {
      const text = child.text ?? "";
      for (
        let index = text.indexOf("|");
        index >= 0;
        index = text.indexOf("|", index + 1)
      ) {
        pipes.push(offset + index);
      }
    }
  });
  const first = line.search(/\S/u);
  const last = line.trimEnd().length - 1;
  if (
    pipes.length < 2 ||
    pipes[0] !== first ||
    pipes[pipes.length - 1] !== last
  ) {
    return null;
  }
  return pipes
    .slice(1)
    .map((pipe, index) =>
      trim(paragraph.type.schema, content.cut(pipes[index] + 1, pipe)),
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
  return tr
    .setSelection(
      TextSelection.create(tr.doc, tablePos + table.child(0).nodeSize + 3),
    )
    .scrollIntoView();
}

// Leaves out whitespace at the fragment's start and end
function trim(schema: Schema, fragment: Fragment): Fragment {
  const nodes = [...fragment.content];
  const trimText = (
    index: number,
    replace: (text: string) => string,
  ): boolean => {
    const node = nodes[index];
    if (!node.isText) {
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
