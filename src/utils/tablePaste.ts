import type { EditorView } from "prosemirror-view";

import {
  Fragment,
  type Node as ProseMirrorNode,
  Slice,
} from "prosemirror-model";
import { TextSelection, type Transaction } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";

import { buildTable, toCellContent } from "./buildTable";
import { clipboardText } from "./clipboardText";
import { canInsertBlock, insertBlock } from "./insertNode";
import { lineEnding } from "./lineEnding";
import { ensureEdgeParagraphs } from "./tableNormalize";
import { tableDepth } from "./tableRole";
import { inCell, textOutsideTables } from "./tableSelection";
import {
  codeText,
  containsTable,
  fitsCell,
  hasLineEnding,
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

function dispatchPaste(view: EditorView, tr: Transaction): void {
  view.dispatch(
    tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"),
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

// ProseMirror pastes the clipboard's text into code, but without any, it would
// split the code around a table
function pasteIntoCode(view: EditorView, content: Fragment): boolean {
  if (!containsTable(content)) {
    return false;
  }
  const { selection, tr } = view.state;
  dispatchPaste(
    view,
    tr.insertText(codeText(content, selection.$from, selection.$to)),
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
