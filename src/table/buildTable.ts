import type { AlignType } from "mdast";

import {
  Fragment,
  type Mark,
  type Node as ProseMirrorNode,
  type Schema,
} from "prosemirror-model";

import { lineEndingGlobal } from "../utils/lineEnding";

export interface TableCellSource {
  align?: AlignType | undefined;
  content: Fragment;
}

// The first row becomes the header. Only its cells' alignment is kept.
export function buildTable(
  schema: Schema,
  rows: ReadonlyArray<ReadonlyArray<TableCellSource>>,
  width: number,
): ProseMirrorNode {
  return schema.nodes["table"].create(
    null,
    rows.map((row, index) => {
      const cells: Array<ProseMirrorNode> = [];
      for (let column = 0; column < width; column++) {
        const source = row[column] as TableCellSource | undefined;
        const content =
          source === undefined
            ? Fragment.empty
            : toCellContent(schema, source.content);
        cells.push(
          index === 0
            ? schema.nodes["table_header"].create(
                { align: source?.align ?? null },
                content,
              )
            : schema.nodes["table_cell"].create(null, content),
        );
      }
      return schema.nodes[
        index === 0 ? "table_header_row" : "table_row"
      ].create(null, cells);
    }),
  );
}

// Nodes that already fit are kept as they are, not copied: the attributes of
// reference-style images and links are filled in on them after parsing.
export function toCellContent(schema: Schema, content: Fragment): Fragment {
  const cell = schema.nodes["table_cell"];
  const result: Array<ProseMirrorNode> = [];
  // The marks of the space to write before any further content
  let separator: ReadonlyArray<Mark> | null = null;

  const add = (node: ProseMirrorNode): void => {
    if (separator !== null && result.length > 0) {
      result.push(schema.text(" ", separator));
    }
    separator = null;
    result.push(node);
  };
  const addText = (text: string, marks: ReadonlyArray<Mark>): void => {
    if (text !== "") {
      add(
        schema.text(
          text.replace(lineEndingGlobal, " "),
          cell.allowedMarks(marks),
        ),
      );
    }
  };
  const flatten = (fragment: Fragment): void => {
    fragment.forEach((node) => {
      if (node.type.name === "hard_break") {
        separator = cell.allowedMarks(node.marks);
      } else if (node.isText) {
        const text = node.text ?? "";
        if (/[\n\r]/u.test(text)) {
          addText(text, node.marks);
        } else {
          add(node);
        }
      } else if (node.isInline) {
        if (cell.contentMatch.matchType(node.type) === null) {
          addText(node.textContent, node.marks);
        } else {
          add(node);
        }
      } else {
        separator = [];
        if (node.isLeaf) {
          addText(node.textContent, []);
        } else {
          flatten(node.content);
        }
        separator = [];
      }
    });
  };

  flatten(content);
  return Fragment.from(result);
}
