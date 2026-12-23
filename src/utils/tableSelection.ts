import type { Node as ProseMirrorNode, ResolvedPos } from "prosemirror-model";

import {
  type EditorState,
  NodeSelection,
  Selection,
  TextSelection,
} from "prosemirror-state";
import {
  CellSelection,
  type Rect,
  TableMap,
  type TableRect,
} from "prosemirror-tables";

import { isTable, tableDepth } from "./tableRole";

export interface CellRect extends Rect {
  headColumn: number;
  headRow: number;
  table: ProseMirrorNode;
  tablePos: number;
}

export function cellPos(
  doc: ProseMirrorNode,
  tablePos: number,
  row: number,
  column: number,
): number {
  return doc
    .resolve(doc.resolve(tablePos + 1).posAtIndex(row) + 1)
    .posAtIndex(column);
}

// The cells the commands act on: those of `inCell`, or the first cell of a
// table selected as a node
export function cellRect(state: EditorState): CellRect | null {
  const { selection } = state;
  if (selection instanceof NodeSelection && isTable(selection.node)) {
    const table = selection.node;
    return isRectangular(table)
      ? {
          bottom: 1,
          headColumn: 0,
          headRow: 0,
          left: 0,
          right: 1,
          table,
          tablePos: selection.from,
          top: 0,
        }
      : null;
  }
  return inCell(state);
}

// The cells the selection is in. Null for a table selected as a node, whose keys
// are left to other handlers as for any selected node, and in a table that isn't
// rectangular, which can't be edited until it's fixed.
export function inCell({
  selection,
}: Pick<EditorState, "selection">): CellRect | null {
  const anchor = cellAt(
    selection instanceof CellSelection
      ? selection.$anchorCell
      : selection.$anchor,
  );
  const head = cellAt(
    selection instanceof CellSelection ? selection.$headCell : selection.$head,
  );
  if (
    anchor === null ||
    head?.tablePos !== anchor.tablePos ||
    !isRectangular(anchor.table)
  ) {
    return null;
  }
  return {
    bottom: Math.max(anchor.row, head.row) + 1,
    headColumn: head.column,
    headRow: head.row,
    left: Math.min(anchor.column, head.column),
    right: Math.max(anchor.column, head.column) + 1,
    table: anchor.table,
    tablePos: anchor.tablePos,
    top: Math.min(anchor.row, head.row),
  };
}

export function isRectangular(table: ProseMirrorNode): boolean {
  return TableMap.get(table).problems === null;
}

// The rect as prosemirror-tables takes it
export function tableRect({ table, tablePos, ...rect }: CellRect): TableRect {
  return { ...rect, map: TableMap.get(table), table, tableStart: tablePos + 1 };
}

// The nearest text position from `pos` on that isn't in a table
export function textOutsideTables(
  doc: ProseMirrorNode,
  pos: number,
  direction: -1 | 1,
): ResolvedPos | null {
  let from = pos;
  for (;;) {
    const found = Selection.findFrom(doc.resolve(from), direction, true);
    if (!(found instanceof TextSelection)) {
      return null;
    }
    const depth = tableDepth(found.$head);
    if (depth === null) {
      return found.$head;
    }
    from = direction < 0 ? found.$head.before(depth) : found.$head.after(depth);
  }
}

function cellAt($pos: ResolvedPos): {
  column: number;
  row: number;
  table: ProseMirrorNode;
  tablePos: number;
} | null {
  const depth = tableDepth($pos);
  return depth === null || $pos.depth === depth
    ? null
    : {
        column: $pos.index(depth + 1),
        row: $pos.index(depth),
        table: $pos.node(depth),
        tablePos: $pos.before(depth),
      };
}
