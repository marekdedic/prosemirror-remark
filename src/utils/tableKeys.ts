import type { Node as ProseMirrorNode, ResolvedPos } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { deleteSelection } from "prosemirror-commands";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection, deleteCellSelection } from "prosemirror-tables";

import { isCompositionKey } from "./ControlField";
import { isAtStart } from "./isAtStart";
import { isMac } from "./isMac";
import { isRightToLeft } from "./isRightToLeft";
import { isIgnoringDOMChange } from "./tableDOMChange";
import { isTable, tableDepth } from "./tableRole";
import {
  cellPos,
  type CellRect,
  inCell,
  textOutsideTables,
} from "./tableSelection";

type ArrowKey = "down" | "left" | "right" | "up";

type TextblockEdge = Parameters<EditorView["endOfTextblock"]>[0];

const arrowDirections: Record<string, ArrowKey> = {
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
};

// The base keymap does nothing at the edge of an isolating cell, and the browser
// would then merge or split the cells in the DOM. So in a cell, keys that could
// do that are either handled here or do nothing. Keys that ProseMirror creates
// from DOM changes on mobile come here too.
export function handleTableKey(
  view: EditorView,
  event: KeyboardEvent,
): boolean {
  if (isSyntheticKey(event) && isIgnoringDOMChange(view)) {
    return true;
  }
  if (!view.editable || view.composing || isCompositionKey(event)) {
    return false;
  }
  const rect = inCell(view.state);
  if (rect === null) {
    return (
      extendSelectionPastTables(view, event) ||
      deleteBeforeNestedCell(view, event)
    );
  }
  if (event.key === "Enter") {
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      moveToCellBelow(view, rect);
    }
    return true;
  }
  if (event.key === "Tab") {
    return moveByTab(view, event, rect);
  }
  const arrow = arrowDirections[event.key] as ArrowKey | undefined;
  if (
    arrow !== undefined &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  ) {
    return event.shiftKey
      ? selectCells(view, rect, arrow)
      : moveFromCell(view, rect, arrow);
  }
  if (isBackspace(event)) {
    return (
      selectTableFromFirstCell(view, event, rect) ||
      deleteInCell(view, () => isAtStart(view.state, view))
    );
  }
  if (isCut(event) && !view.state.selection.empty) {
    return false;
  }
  if (isDelete(event)) {
    return deleteInCell(view, () => view.endOfTextblock("forward"));
  }
  return false;
}

function addRow(
  tr: Transaction,
  table: ProseMirrorNode,
  tablePos: number,
): void {
  const { schema } = tr.doc.type;
  tr.insert(
    tablePos + table.nodeSize - 1,
    schema.nodes["table_row"].create(
      null,
      table.child(0).children.map(() => schema.nodes["table_cell"].create()),
    ),
  );
}

// -1 when the key moves backwards in the document
function arrowDirection(view: EditorView, key: ArrowKey, pos: number): -1 | 1 {
  return key === "up" ||
    (key !== "down" &&
      (key === "left") !== isRightToLeft(view.domAtPos(pos).node))
    ? -1
    : 1;
}

// Before a quote or a list with nothing but a one-cell table, the base keymap
// would move the cell's content out, deleting the rest. This does what it does
// before a larger table.
function deleteBeforeNestedCell(
  view: EditorView,
  event: KeyboardEvent,
): boolean {
  const { doc, selection, tr } = view.state;
  const { $from, empty } = selection;
  if (
    !empty ||
    !$from.parent.isTextblock ||
    isCut(event) ||
    !(isDelete(event) || isMacDeleteWord(event)) ||
    !view.endOfTextblock("forward")
  ) {
    return false;
  }
  const pos = $from.after();
  const { nodeAfter } = doc.resolve(pos);
  if (nodeAfter === null || !hasOnlyCell(nodeAfter)) {
    return false;
  }
  if ($from.parent.content.size === 0) {
    tr.delete($from.before(), pos);
    tr.setSelection(Selection.near(tr.doc.resolve($from.before())));
  } else if (NodeSelection.isSelectable(nodeAfter)) {
    tr.setSelection(NodeSelection.create(doc, pos));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

function deleteInCell(view: EditorView, isAtEdge: () => boolean): boolean {
  const { state } = view;
  if (state.selection instanceof CellSelection) {
    return deleteCellSelection(state, view.dispatch.bind(view));
  }
  if (state.selection instanceof NodeSelection) {
    return deleteSelection(state, view.dispatch.bind(view));
  }
  return state.selection.empty && isAtEdge();
}

// A selection reaching into a table takes in the whole table, so the key
// that would move its end into the table moves it past the table instead.
// Otherwise the selection could never be shrunk back over it.
function extendSelectionPastTables(
  view: EditorView,
  event: KeyboardEvent,
): boolean {
  const { doc, selection, tr } = view.state;
  if (!(selection instanceof TextSelection)) {
    return false;
  }
  const { $head } = selection;
  const extended = extension(view, event, selection);
  if (extended === null) {
    return false;
  }
  const { direction, edge } = extended;
  const pos = direction < 0 ? $head.before() : $head.after();
  const next = Selection.findFrom(doc.resolve(pos), direction, true);
  if (
    next === null ||
    tableDepth(next.$head) === null ||
    !isHeadAtEdge(view, edge)
  ) {
    return false;
  }
  const $target = textOutsideTables(doc, pos, direction);
  if ($target !== null) {
    view.dispatch(
      tr
        .setSelection(TextSelection.create(doc, selection.anchor, $target.pos))
        .scrollIntoView(),
    );
  }
  return true;
}

// Where the key would extend the selection to, and the edge of its head's
// textblock that the head has to be at for the key to move it out
function extension(
  view: EditorView,
  event: KeyboardEvent,
  { $head, anchor, head }: TextSelection,
): { direction: -1 | 1; edge: TextblockEdge } | null {
  if (!event.shiftKey || event.metaKey) {
    return null;
  }
  const isPlain = !event.altKey && !event.ctrlKey;
  const byText = (
    direction: -1 | 1,
  ): { direction: -1 | 1; edge: TextblockEdge } => ({
    direction,
    edge: direction < 0 ? "backward" : "forward",
  });
  if (event.key === "PageUp" || event.key === "PageDown") {
    const direction = event.key === "PageUp" ? -1 : 1;
    // When it grows the selection, the browser can go further than the table
    const shrinks = direction < 0 ? anchor < head : anchor > head;
    return isPlain && shrinks ? byText(direction) : null;
  }
  const key = arrowDirections[event.key] as
    (typeof arrowDirections)[string] | undefined;
  if (key === undefined) {
    return null;
  }
  const direction = arrowDirection(view, key, $head.pos);
  if (isPlain) {
    return { direction, edge: key };
  }
  // Moves by a word or a paragraph, which stops at the textblock's edge first
  const isByUnit = isMac()
    ? event.altKey && !event.ctrlKey
    : event.ctrlKey && !event.altKey;
  return isByUnit ? byText(direction) : null;
}

function hasOnlyCell(node: ProseMirrorNode): boolean {
  if (node.isTextblock || node.childCount !== 1) {
    return false;
  }
  const child = node.child(0);
  return isTable(child)
    ? child.childCount === 1 && child.child(0).childCount === 1
    : hasOnlyCell(child);
}

function isBackspace(event: KeyboardEvent): boolean {
  return (
    (event.key === "Backspace" && !isForwardBackspace(event)) ||
    (isMac() && event.ctrlKey && event.key === "h")
  );
}

// The browser cuts on it, except on a Mac
function isCut(event: KeyboardEvent): boolean {
  return (
    event.key === "Delete" &&
    event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !isMac()
  );
}

function isDelete(event: KeyboardEvent): boolean {
  return (
    event.key === "Delete" ||
    isForwardBackspace(event) ||
    (isMac() && event.ctrlKey && (event.key === "d" || event.key === "k"))
  );
}

function isForwardBackspace(event: KeyboardEvent): boolean {
  return isMac() && event.ctrlKey && event.altKey && event.key === "Backspace";
}

// `endOfTextblock` looks at the selection's start for "up" and at its end for
// "down", whichever of them is the head
function isHeadAtEdge(view: EditorView, edge: TextblockEdge): boolean {
  const { state } = view;
  const { empty, head } = state.selection;
  return view.endOfTextblock(
    edge,
    empty
      ? state
      : state.apply(
          state.tr.setSelection(TextSelection.create(state.doc, head)),
        ),
  );
}

// With Alt, the key is the character it would type
function isMacDeleteWord(event: KeyboardEvent): boolean {
  return (
    isMac() &&
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- The base keymap goes by it
    event.keyCode === 68
  );
}

// The first `Backspace` at the start of the table selects it, the second
// deletes it
// ProseMirror creates the keys it takes DOM changes for as plain events. Checked
// without `instanceof`, which fails for an editor in another window.
function isSyntheticKey(event: KeyboardEvent): boolean {
  return (
    typeof (event as Partial<KeyboardEvent>).getModifierState !== "function"
  );
}

// Selects the content of the next or the previous cell in reading order. After
// the last cell, adds a row. Before the first cell, it's left to the browser, so
// that the focus can leave the editor.
function moveByTab(
  view: EditorView,
  event: KeyboardEvent,
  { headColumn, headRow, table, tablePos }: CellRect,
): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }
  const width = table.child(0).childCount;
  const index = headRow * width + headColumn + (event.shiftKey ? -1 : 1);
  if (index < 0) {
    return false;
  }
  const { tr } = view.state;
  if (index === table.childCount * width) {
    addRow(tr, table, tablePos);
  }
  const $cell = tr.doc.resolve(
    cellPos(tr.doc, tablePos, Math.floor(index / width), index % width) + 1,
  );
  view.dispatch(
    tr
      .setSelection(TextSelection.create(tr.doc, $cell.start(), $cell.end()))
      .scrollIntoView(),
  );
  return true;
}

// Moves to the previous or the next cell in reading order, so that a row's last
// cell is followed by the next row's first. Moving up or down and leaving the
// table are left to ProseMirror, the browser and plugins such as gap cursor.
function moveFromCell(
  view: EditorView,
  { headColumn, headRow, table, tablePos }: CellRect,
  key: ArrowKey,
): boolean {
  const { doc, selection, tr } = view.state;
  const $cell = doc.resolve(cellPos(doc, tablePos, headRow, headColumn) + 1);
  const direction = arrowDirection(view, key, $cell.pos);
  if (selection instanceof CellSelection) {
    view.dispatch(
      tr
        .setSelection(
          TextSelection.create(
            doc,
            direction < 0 ? $cell.start() : $cell.end(),
          ),
        )
        .scrollIntoView(),
    );
    return true;
  }
  const index = headRow * table.child(0).childCount + headColumn + direction;
  if (
    key === "up" ||
    key === "down" ||
    index < 0 ||
    index === table.childCount * table.child(0).childCount ||
    !(selection instanceof TextSelection) ||
    !selection.empty ||
    !view.endOfTextblock(key)
  ) {
    return false;
  }
  const target = Selection.findFrom(
    doc.resolve(direction < 0 ? $cell.before() : $cell.after()),
    direction,
  );
  if (target === null) {
    return false;
  }
  view.dispatch(tr.setSelection(target).scrollIntoView());
  return true;
}

function moveToCellBelow(
  view: EditorView,
  { headColumn, headRow, table, tablePos }: CellRect,
): void {
  const { tr } = view.state;
  if (headRow === table.childCount - 1) {
    addRow(tr, table, tablePos);
  }
  const $cell = tr.doc.resolve(
    cellPos(tr.doc, tablePos, headRow + 1, headColumn) + 1,
  );
  view.dispatch(
    tr.setSelection(TextSelection.create(tr.doc, $cell.end())).scrollIntoView(),
  );
}

// Starts a cell selection from the head's cell, or extends one, to the next
// cell in the direction of the key. At the table's edge, does nothing.
function selectCells(
  view: EditorView,
  { headColumn, headRow, table, tablePos }: CellRect,
  key: ArrowKey,
): boolean {
  const { doc, selection, tr } = view.state;
  const headCell = cellPos(doc, tablePos, headRow, headColumn);
  let $anchorCell: ResolvedPos;
  if (selection instanceof CellSelection) {
    $anchorCell = selection.$anchorCell;
  } else if (selection instanceof TextSelection && isHeadAtEdge(view, key)) {
    $anchorCell = doc.resolve(headCell);
  } else {
    return false;
  }
  const direction = arrowDirection(view, key, headCell + 1);
  const isVertical = key === "up" || key === "down";
  const row = headRow + (isVertical ? direction : 0);
  const column = headColumn + (isVertical ? 0 : direction);
  if (
    row >= 0 &&
    row < table.childCount &&
    column >= 0 &&
    column < table.child(0).childCount
  ) {
    view.dispatch(
      tr
        .setSelection(
          new CellSelection(
            $anchorCell,
            doc.resolve(cellPos(doc, tablePos, row, column)),
          ),
        )
        .scrollIntoView(),
    );
  }
  return true;
}

function selectTableFromFirstCell(
  view: EditorView,
  event: KeyboardEvent,
  { headColumn, headRow, tablePos }: CellRect,
): boolean {
  const { doc, selection, tr } = view.state;
  if (
    event.key !== "Backspace" ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    headRow !== 0 ||
    headColumn !== 0 ||
    !(selection instanceof TextSelection) ||
    !isAtStart(view.state, view)
  ) {
    return false;
  }
  view.dispatch(
    tr.setSelection(NodeSelection.create(doc, tablePos)).scrollIntoView(),
  );
  return true;
}
