import type { EditorView } from "prosemirror-view";

import {
  Fragment,
  type Node as ProseMirrorNode,
  Slice,
} from "prosemirror-model";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";

import { canInsertBlock, insertBlock } from "../utils/insertNode";
import { buildTable, toCellContent } from "./buildTable";
import { besideBlock, losesContentAsText } from "./tableDrop";
import { ensureEdgeParagraphs } from "./tableNormalize";
import { isTable, tableDepth } from "./tableRole";
import { inCell, textOutsideTables } from "./tableSelection";
import {
  codeText,
  containsTable,
  fitsCell,
  hasLineEnding,
  literalText,
  pasteGrid,
  tableBetweenBlanks,
  textFromCell,
  toGrid,
  unwrap,
} from "./tableSlice";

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
        table === null ? slice : new Slice(Fragment.from(table), 0, 0),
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
    (fits
      ? null
      : literalText(schema, event.clipboardData, selection.$from.marks())) ??
    toCellContent(schema, content);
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

function dispatchPaste(view: EditorView, tr: Transaction): void {
  view.dispatch(
    tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"),
  );
}

// ProseMirror pastes the clipboard's text into code, but without any, it would
// split the code around a table, even one that only wraps what was copied from
// inside a cell
function pasteIntoCode(view: EditorView, slice: Slice): boolean {
  if (!containsTable(slice.content)) {
    return false;
  }
  const { schema, selection: target, tr } = view.state;
  const inline = textFromCell(slice)?.content;
  const content =
    inline === undefined
      ? slice
      : new Slice(
          Fragment.from(
            schema.nodes["paragraph"].create(
              null,
              toCellContent(schema, inline),
            ),
          ),
          0,
          0,
        );
  if (!losesContentAsText(content.content)) {
    // Deleting the selection first could delete the code block with it
    dispatchPaste(
      view,
      tr.insertText(codeText(content.content, target.$from, target.$to)),
    );
    return true;
  }
  tr.deleteSelection();
  if (!besideBlock(content)(tr, tr.selection.from)) {
    return true;
  }
  const { selection } = tr;
  if (!(selection instanceof NodeSelection)) {
    tr.setSelection(Selection.near(selection.$head, -1));
  } else if (isTable(selection.node)) {
    selectAfterTable(tr, selection.to);
  }
  dispatchPaste(view, tr);
  return true;
}

function pasteTable(view: EditorView, table: ProseMirrorNode): boolean {
  const { schema, tr } = view.state;
  if (!canInsertBlock(view.state, schema.nodes["table"])) {
    return false;
  }
  const pos = insertBlock(tr, table);
  selectAfterTable(tr, pos + table.nodeSize);
  dispatchPaste(view, tr);
  return true;
}

function selectAfterTable(tr: Transaction, end: number): void {
  const inserted = tr.mapping.maps.length;
  ensureEdgeParagraphs(tr);
  const $after = textOutsideTables(
    tr.doc,
    tr.mapping.slice(inserted).map(end, -1),
    1,
  );
  if ($after !== null) {
    tr.setSelection(TextSelection.create(tr.doc, $after.pos));
  }
}
