import type { AlignType, Table, TableRow } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Processor } from "unified";
import type { Node as UnistNode } from "unist";

import { gfmTableFromMarkdown, gfmTableToMarkdown } from "mdast-util-gfm-table";
import { gfmTable } from "micromark-extension-gfm-table";
import {
  type Command,
  NodeSelection,
  Plugin,
  type Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import {
  addRow,
  removeColumn,
  removeRow,
  tableEditing,
  TableMap,
  type TableRect,
} from "prosemirror-tables";
import { type Extension, NodeExtension } from "prosemirror-unified";

import { buildTable } from "../utils/buildTable";
import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { displayWidth } from "../utils/displayWidth";
import { canInsertBlock, insertBlock } from "../utils/insertNode";
import { tableAlignPlugin } from "../utils/tableAlign";
import { keepCutCells } from "../utils/tableCut";
import { tableParseRules } from "../utils/tableDOM";
import { unescapeTablePipes } from "../utils/tableEscapes";
import { markTableHeaders } from "../utils/tableHeader";
import { tableInputRule } from "../utils/tableInput";
import { handleTableKey } from "../utils/tableKeys";
import { tableToMarkdown } from "../utils/tableMarkdown";
import { tableNormalizePlugin } from "../utils/tableNormalize";
import { handleTablePaste } from "../utils/tablePaste";
import { isTable, tableDepth } from "../utils/tableRole";
import { cellPos, type CellRect, cellRect } from "../utils/tableSelection";
import { ParagraphExtension } from "./ParagraphExtension";
import { TableCellExtension } from "./TableCellExtension";
import { TableHeaderExtension } from "./TableHeaderExtension";
import { TableHeaderRowExtension } from "./TableHeaderRowExtension";
import { TableRowExtension } from "./TableRowExtension";

export class TableExtension extends NodeExtension<Table> {
  public override dependencies(): Array<Extension> {
    return [
      new ParagraphExtension(),
      // TableHeaderRowExtension needs to come before TableRowExtension:
      // prosemirror-tables creates new rows from the last type of a row.
      new TableHeaderRowExtension(),
      new TableRowExtension(),
      new TableHeaderExtension(),
      new TableCellExtension(),
    ];
  }

  public override proseMirrorInputRules(): Array<InputRule> {
    return [tableInputRule()];
  }

  public override proseMirrorNodeName(): string {
    return "table";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      content: "table_header_row table_row*",
      group: "block",
      isolating: true,
      parseDOM: tableParseRules,
      tableRole: "table",
      toDOM: (): DOMOutputSpec => [
        "table",
        { class: "prosemirror-remark-table" },
        ["tbody", 0],
      ],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
    convertedChildren: Array<TableRow>,
  ): Array<Table> {
    const align = node
      .child(0)
      .children.map((cell) => cell.attrs["align"] as AlignType);
    return [
      {
        align,
        // Written as it would be read, without the cells past the header's
        // width
        children: convertedChildren.map((row) => ({
          ...row,
          children: row.children.slice(0, align.length),
        })),
        type: this.unistNodeName(),
      },
    ];
  }

  public override proseMirrorPlugins(): Array<Plugin> {
    return [
      tableNormalizePlugin(),
      new Plugin({
        appendTransaction: keepCutCells,
        props: { handleKeyDown: handleTableKey, handlePaste: handleTablePaste },
      }),
      tableAlignPlugin(),
      tableEditing({ allowTableNodeSelection: true }),
    ];
  }

  public override unifiedInitializationHook(
    processor: Processor<UnistNode, UnistNode, UnistNode, UnistNode, string>,
  ): Processor<UnistNode, UnistNode, UnistNode, UnistNode, string> {
    return processor
      .use(markTableHeaders)
      .use(unescapeTablePipes)
      .use(
        buildUnifiedExtension(
          [gfmTable()],
          [gfmTableFromMarkdown()],
          [
            gfmTableToMarkdown({
              stringLength: displayWidth,
              tableCellPadding: true,
              tablePipeAlign: true,
            }),
            tableToMarkdown,
          ],
        ),
      );
  }

  public override unistNodeName(): "table" {
    return "table";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Table,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return [
      buildTable(
        proseMirrorSchema,
        convertedChildren.map((row) =>
          row.children.map((cell) => ({
            align: cell.attrs["align"] as AlignType | undefined,
            content: cell.content,
          })),
        ),
        convertedChildren[0].childCount,
      ),
    ];
  }
}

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
