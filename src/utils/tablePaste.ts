import type { AlignType } from "mdast";
import type { EditorView } from "prosemirror-view";

import {
  Fragment,
  type Node as ProseMirrorNode,
  type Schema,
  Slice,
} from "prosemirror-model";
import { TextSelection, type Transaction } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";

import { buildTable, type TableCellSource, toCellContent } from "./buildTable";
import { clipboardText } from "./clipboardText";
import { canInsertBlock, insertBlock } from "./insertNode";
import { lineEnding } from "./lineEnding";
import { ensureEdgeParagraphs } from "./tableNormalize";
import { isTable, tableDepth } from "./tableRole";
import {
  cellPos,
  type CellRect,
  inCell,
  textOutsideTables,
} from "./tableSelection";

type Grid = Array<Array<TableCellSource>>;

// Prosemirror-tables would paste cells with their types, so a header cell could
// end up in the body, and leave other content to ProseMirror, which splits the
// table around blocks.
export function handleTablePaste(
  view: EditorView,
  event: ClipboardEvent,
  slice: Slice,
): boolean {
  const { selection } = view.state;
  if (slice.size === 0) {
    // Prosemirror-tables would replace the selected cells with empty ones
    return selection instanceof CellSelection;
  }
  const rect = inCell(view.state);
  const content = unwrap(
    (rect === null ? null : tableBetweenBlanks(slice)) ?? slice,
  );
  const grid = toGrid(content);
  if (rect === null) {
    if (tableDepth(selection.$from) !== null) {
      return false;
    }
    const table =
      grid === null
        ? null
        : buildTable(view.state.schema, grid, grid[0].length);
    if (selection.$from.parent.type.spec.code === true) {
      return pasteIntoCode(
        view,
        table === null ? content : Fragment.from(table),
      );
    }
    if (table !== null) {
      return pasteTable(view, table);
    }
    // Where there's no text to put it in, ProseMirror would keep the table that
    // text copied from a cell is wrapped in
    const text = selection.$from.parent.inlineContent
      ? null
      : textFromCell(slice);
    if (text === null) {
      return false;
    }
    dispatchPaste(view, view.state.tr.replaceSelection(text));
    return true;
  }
  if (grid !== null) {
    dispatchPaste(view, pasteGrid(view.state.tr, rect, grid));
    return true;
  }
  const { schema } = view.state;
  const fits = fitsCell(schema, content);
  const inCells = selection instanceof CellSelection;
  if (fits && !inCells && !hasLineEnding(content)) {
    return false;
  }
  const flat =
    (fits ? null : literalText(view, event)) ?? toCellContent(schema, content);
  if (flat.size > 0) {
    dispatchPaste(
      view,
      inCells
        ? pasteGrid(view.state.tr, rect, [[{ content: flat }]])
        : view.state.tr.replaceSelection(new Slice(flat, 0, 0)),
    );
  }
  return true;
}

function containsTable(content: Fragment): boolean {
  return content.content.some(
    (node) => isTable(node) || containsTable(node.content),
  );
}

function dispatchPaste(view: EditorView, tr: Transaction): void {
  view.dispatch(
    tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"),
  );
}

function fitsCell(schema: Schema, content: Fragment): boolean {
  return schema.nodes["table_cell"].validContent(content);
}

function hasLineEnding(content: Fragment): boolean {
  return content.content.some((node) => lineEnding.test(node.textContent));
}

function isBlankParagraph(node: ProseMirrorNode): boolean {
  return (
    node.type.name === "paragraph" &&
    node.children.every(
      (child) =>
        child.type.name === "hard_break" ||
        (child.isText && !/\S/u.test(child.text ?? "")),
    )
  );
}

// Flattening parsed Markdown would lose its syntax, such as that of a heading or
// a horizontal rule. Null when the clipboard has something better than text.
function literalText(view: EditorView, event: ClipboardEvent): Fragment | null {
  const data = event.clipboardData;
  if (data?.getData("text/html") !== "") {
    return null;
  }
  const text = clipboardText(data)
    .split(lineEnding)
    .filter((line) => line !== "")
    .join(" ");
  const { schema, selection } = view.state;
  return text === ""
    ? null
    : toCellContent(
        schema,
        Fragment.from(schema.text(text, selection.$from.marks())),
      );
}

// Replaces the content of cells, not the cells, so that they keep their type and
// alignment. The grid is repeated over a larger selection, and the table grows
// to hold a grid that sticks out of it.
function pasteGrid(
  tr: Transaction,
  { bottom, left, right, table, tablePos, top }: CellRect,
  grid: Grid,
): Transaction {
  const { nodes } = table.type.schema;
  const areaBottom = Math.max(bottom, top + grid.length);
  const areaRight = Math.max(right, left + grid[0].length);
  const width = Math.max(table.child(0).childCount, areaRight);
  const pasted = (row: number, column: number): Fragment =>
    row < top || row >= areaBottom || column < left || column >= areaRight
      ? Fragment.empty
      : toCellContent(
          table.type.schema,
          grid[(row - top) % grid.length][(column - left) % grid[0].length]
            .content,
        );
  const newCells = (row: number, from: number): Array<ProseMirrorNode> =>
    Array.from({ length: width - from }, (_, index) =>
      nodes[row === 0 ? "table_header" : "table_cell"].create(
        null,
        pasted(row, from + index),
      ),
    );

  // From the end, so that earlier positions stay valid
  const { doc } = tr;
  for (let row = areaBottom - 1; row >= table.childCount; row--) {
    tr.insert(
      tablePos + table.nodeSize - 1,
      nodes["table_row"].create(null, newCells(row, 0)),
    );
  }
  for (let row = table.childCount - 1; row >= 0; row--) {
    const cells = table.child(row);
    if (width > cells.childCount) {
      tr.insert(
        cellPos(doc, tablePos, row, cells.childCount),
        newCells(row, cells.childCount),
      );
    }
    if (row < top || row >= areaBottom) {
      continue;
    }
    for (
      let column = Math.min(areaRight, cells.childCount) - 1;
      column >= left;
      column--
    ) {
      const start = cellPos(doc, tablePos, row, column) + 1;
      tr.replaceWith(
        start,
        start + cells.child(column).content.size,
        pasted(row, column),
      );
    }
  }
  return tr.setSelection(
    CellSelection.create(
      tr.doc,
      cellPos(tr.doc, tablePos, top, left),
      cellPos(tr.doc, tablePos, areaBottom - 1, areaRight - 1),
    ),
  );
}

// ProseMirror pastes the clipboard's text into code, but without any, it would
// split the code around a table
function pasteIntoCode(view: EditorView, content: Fragment): boolean {
  if (!containsTable(content)) {
    return false;
  }
  dispatchPaste(
    view,
    view.state.tr.insertText(content.content.map(plainText).join("\n")),
  );
  return true;
}

function pasteTable(view: EditorView, table: ProseMirrorNode): boolean {
  const { schema, tr } = view.state;
  if (!canInsertBlock(view.state, schema.nodes["table"])) {
    return false;
  }
  const pos = insertBlock(tr, table);
  const inserted = tr.mapping.maps.length;
  ensureEdgeParagraphs(tr);
  const $after = textOutsideTables(
    tr.doc,
    tr.mapping.slice(inserted).map(pos + table.nodeSize, -1),
    1,
  );
  if ($after !== null) {
    tr.setSelection(TextSelection.create(tr.doc, $after.pos));
  }
  dispatchPaste(view, tr);
  return true;
}

function plainText(node: ProseMirrorNode): string {
  if (isTable(node)) {
    return node.children
      .map((row) => row.children.map((cell) => cell.textContent).join("\t"))
      .join("\n");
  }
  return node.isTextblock || node.isInline || node.isLeaf
    ? node.textContent
    : node.children.map(plainText).join("\n");
}

// A selection over a table takes in the edges of the paragraphs around it
function tableBetweenBlanks({ content }: Slice): Slice | null {
  const blocks = content.content.filter((node) => !isBlankParagraph(node));
  // On its own, the table can be what a part of it was copied with
  return content.childCount > 1 && blocks.length === 1 && isTable(blocks[0])
    ? new Slice(Fragment.from(blocks[0]), 0, 0)
    : null;
}

// What the slice would be if its text was copied from a paragraph in place of the
// table. Null if it isn't text from inside one cell.
function textFromCell(slice: Slice): Slice | null {
  const ancestors: Array<ProseMirrorNode> = [];
  let { content, openEnd, openStart } = slice;
  while (content.childCount === 1 && openStart > 0 && openEnd > 0) {
    const node = content.child(0);
    if (isTable(node)) {
      const { schema } = node.type;
      const text = unwrap(new Slice(content, openStart, openEnd));
      return text.size > 0 && fitsCell(schema, text)
        ? new Slice(
            ancestors.reduceRight(
              (wrapped, ancestor) => Fragment.from(ancestor.copy(wrapped)),
              Fragment.from(schema.nodes["paragraph"].create(null, text)),
            ),
            ancestors.length + 1,
            ancestors.length + 1,
          )
        : null;
    }
    ancestors.push(node);
    ({ content } = node);
    openStart--;
    openEnd--;
  }
  return null;
}

// The cells if the content is a part of a table, padded to a rectangle
function toGrid(content: Fragment): Grid | null {
  const roles = new Set(
    content.content.map(
      (node) => node.type.spec["tableRole"] as string | undefined,
    ),
  );
  let rows: Array<ReadonlyArray<ProseMirrorNode>>;
  if (roles.size === 1 && roles.has("row")) {
    rows = content.content.map((row) => row.children);
  } else if (
    [...roles].every((role) => role === "cell" || role === "header_cell")
  ) {
    rows = [content.content];
  } else {
    return null;
  }
  const width = Math.max(...rows.map((row) => row.length));
  return width === 0
    ? null
    : rows.map((row) =>
        Array.from({ length: width }, (_, column) => {
          const cell = row[column] as ProseMirrorNode | undefined;
          return {
            align: cell?.attrs["align"] as AlignType | undefined,
            content: cell?.content ?? Fragment.empty,
          };
        }),
      );
}

// Removes what the content is wrapped in only because it was copied from there.
// ProseMirror opens a pasted slice except at isolating nodes, so a whole table
// is closed.
function unwrap(slice: Slice): Fragment {
  let { content, openEnd, openStart } = slice;
  while (content.childCount === 1) {
    const node = content.child(0);
    if (
      !(isTable(node) || (openStart > 0 && openEnd > 0)) ||
      (node.type.spec["tableRole"] === undefined &&
        node.type.name !== "paragraph")
    ) {
      break;
    }
    ({ content } = node);
    openStart--;
    openEnd--;
  }
  return content;
}
