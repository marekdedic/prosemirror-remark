import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { deleteSelection } from "prosemirror-commands";
import { NodeSelection, Selection, TextSelection } from "prosemirror-state";
import { CellSelection, deleteCellSelection } from "prosemirror-tables";

import { isCompositionKey } from "./ControlField";
import { isAtStart } from "./isAtStart";
import { isMac } from "./isMac";
import { isRightToLeft } from "./isRightToLeft";
import { isTable, tableDepth } from "./tableRole";
import {
  cellPos,
  type CellRect,
  inCell,
  textOutsideTables,
} from "./tableSelection";

type TextblockEdge = Parameters<EditorView["endOfTextblock"]>[0];

const arrowDirections: Record<string, "down" | "left" | "right" | "up"> = {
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
  if (isBackspace(event)) {
    return deleteInCell(view, () => isAtStart(view.state, view));
  }
  if (isCut(event) && !view.state.selection.empty) {
    return false;
  }
  if (isDelete(event)) {
    return deleteInCell(view, () => view.endOfTextblock("forward"));
  }
  return false;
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
  const direction =
    key === "up" ||
    (key !== "down" &&
      (key === "left") !== isRightToLeft(view.domAtPos($head.pos).node))
      ? -1
      : 1;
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

function moveToCellBelow(
  view: EditorView,
  { headColumn, headRow, table, tablePos }: CellRect,
): void {
  const { schema, tr } = view.state;
  if (headRow === table.childCount - 1) {
    tr.insert(
      tablePos + table.nodeSize - 1,
      schema.nodes["table_row"].create(
        null,
        table.child(0).children.map(() => schema.nodes["table_cell"].create()),
      ),
    );
  }
  const $cell = tr.doc.resolve(
    cellPos(tr.doc, tablePos, headRow + 1, headColumn) + 1,
  );
  view.dispatch(
    tr.setSelection(TextSelection.create(tr.doc, $cell.end())).scrollIntoView(),
  );
}
