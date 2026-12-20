import {
  type Command,
  NodeSelection,
  type Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import {
  addRow,
  removeColumn,
  removeRow,
  TableMap,
  type TableRect,
} from "prosemirror-tables";

import { buildTable } from "./buildTable";
import { canInsertBlock, insertBlock } from "./insertNode";
import { isTable, tableDepth } from "./tableRole";
import { cellPos, type CellRect, cellRect } from "./tableSelection";

/**
 * Adds a column to the right of the selected cells, with an empty header cell
 * without alignment.
 */
export function addTableColumnAfter(): Command {
  return tableCommand(
    () => true,
    (tr, rect) => {
      addColumn(tr, rect, rect.right);
    },
  );
}

/**
 * Adds a column to the left of the selected cells, with an empty header cell
 * without alignment.
 */
export function addTableColumnBefore(): Command {
  return tableCommand(
    () => true,
    (tr, rect) => {
      addColumn(tr, rect, rect.left);
    },
  );
}

/**
 * Adds an empty row below the selected cells.
 */
export function addTableRowAfter(): Command {
  return tableCommand(
    () => true,
    (tr, rect) => {
      addRow(tr, tableRect(rect), rect.bottom);
    },
  );
}

/**
 * Adds an empty row above the selected cells. Doesn't apply in the header row,
 * as nothing can go above it.
 */
export function addTableRowBefore(): Command {
  return tableCommand(
    (rect) => rect.top > 0,
    (tr, rect) => {
      addRow(tr, tableRect(rect), rect.top);
    },
  );
}

/**
 * Deletes the table with the selection.
 */
export function deleteTable(): Command {
  return tableCommand(
    () => true,
    (tr, { table, tablePos }) => {
      tr.delete(tablePos, tablePos + table.nodeSize);
    },
  );
}

/**
 * Deletes the columns of the selected cells. Doesn't apply when they are all of
 * the table's columns.
 */
export function deleteTableColumn(): Command {
  return tableCommand(
    (rect) => rect.right - rect.left < rect.table.child(0).childCount,
    (tr, rect) => {
      for (let column = rect.right - 1; column >= rect.left; column--) {
        const table = tr.doc.nodeAt(rect.tablePos);
        if (table !== null) {
          removeColumn(tr, tableRect({ ...rect, table }), column);
        }
      }
      const width = rect.table.child(0).childCount - (rect.right - rect.left);
      moveToCell(tr, rect, rect.headRow, Math.min(rect.left, width - 1));
    },
  );
}

/**
 * Deletes the rows of the selected cells. Doesn't apply in the header row,
 * which can only be deleted with the whole table. Deleting every other row
 * leaves a table with only the header.
 */
export function deleteTableRow(): Command {
  return tableCommand(
    (rect) => rect.top > 0,
    (tr, rect) => {
      // Rows above the ones deleted keep their positions
      for (let row = rect.bottom - 1; row >= rect.top; row--) {
        removeRow(tr, tableRect(rect), row);
      }
      const height = rect.table.childCount - (rect.bottom - rect.top);
      moveToCell(tr, rect, Math.min(rect.top, height - 1), rect.headColumn);
    },
  );
}

/**
 * Inserts a table with `columns` columns (3 by default) and a header row
 * followed by `rows` body rows (2 by default), with the caret in its first
 * cell. An empty paragraph with the caret is replaced, any other is split.
 * Doesn't apply in a table or in code, or when a size isn't a whole number
 * (at least 1 for `columns`).
 */
export function insertTable({
  columns = 3,
  rows = 2,
}: { columns?: number; rows?: number } = {}): Command {
  return (state, dispatch): boolean => {
    if (
      !Number.isInteger(columns) ||
      columns < 1 ||
      !Number.isInteger(rows) ||
      rows < 0 ||
      isInTable(state.selection) ||
      !canInsertBlock(state, state.schema.nodes["table"])
    ) {
      return false;
    }
    if (dispatch !== undefined) {
      const table = buildTable(
        state.schema,
        Array.from({ length: rows + 1 }, () => []),
        columns,
      );
      const { tr } = state;
      const pos = insertBlock(tr, table);
      dispatch(
        tr.setSelection(TextSelection.create(tr.doc, pos + 3)).scrollIntoView(),
      );
    }
    return true;
  };
}

/**
 * Sets the alignment of the columns of the selected cells.
 */
export function setTableColumnAlign(
  align: "center" | "left" | "right" | null,
): Command {
  return (state, dispatch): boolean => {
    const rect = cellRect(state);
    if (rect === null) {
      return false;
    }
    if (dispatch !== undefined) {
      const { tr } = state;
      for (let column = rect.left; column < rect.right; column++) {
        const pos = cellPos(tr.doc, rect.tablePos, 0, column);
        if (tr.doc.nodeAt(pos)?.attrs["align"] !== align) {
          tr.setNodeAttribute(pos, "align", align);
        }
      }
      if (tr.docChanged) {
        dispatch(tr);
      }
    }
    return true;
  };
}

// Not upstream's `addColumn`, which puts a body cell in the header row of a
// table with only a header
function addColumn(tr: Transaction, rect: CellRect, column: number): void {
  const { schema } = tr.doc.type;
  const { map, table, tableStart } = tableRect(rect);
  for (let row = 0; row < map.height; row++) {
    tr.insert(
      tr.mapping.map(tableStart + map.positionAt(row, column, table)),
      schema.nodes[row === 0 ? "table_header" : "table_cell"].create(),
    );
  }
}

// Also in a table that isn't rectangular, where `cellRect` finds nothing
function isInTable(selection: Selection): boolean {
  return (
    (selection instanceof NodeSelection && isTable(selection.node)) ||
    tableDepth(selection.$from) !== null ||
    tableDepth(selection.$to) !== null
  );
}

// Puts the caret at the end of a cell, unless the table is selected as a node
function moveToCell(
  tr: Transaction,
  { tablePos }: CellRect,
  row: number,
  column: number,
): void {
  if (!(tr.selection instanceof NodeSelection && isTable(tr.selection.node))) {
    const $cell = tr.doc.resolve(cellPos(tr.doc, tablePos, row, column) + 1);
    tr.setSelection(TextSelection.create(tr.doc, $cell.end()));
  }
}

function tableCommand(
  applies: (rect: CellRect) => boolean,
  apply: (tr: Transaction, rect: CellRect) => void,
): Command {
  return (state, dispatch): boolean => {
    const rect = cellRect(state);
    if (rect === null || !applies(rect)) {
      return false;
    }
    if (dispatch !== undefined) {
      const { tr } = state;
      apply(tr, rect);
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function tableRect({ table, tablePos, ...rect }: CellRect): TableRect {
  return { ...rect, map: TableMap.get(table), table, tableStart: tablePos + 1 };
}
