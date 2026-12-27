import type { Node as ProseMirrorNode, ResolvedPos } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { Plugin, Selection, TextSelection } from "prosemirror-state";
import { cellAround } from "prosemirror-tables";

import { tableDepth } from "./tableRole";

// A mouse drag from a cell is `prosemirror-tables`'s, which keeps a
// `CellSelection` in the drag's table. While the pointer is outside that table,
// this sets a text selection from the start cell to the pointer instead, which
// normalisation widens over the whole table, as for a drag into a table. It has
// to come after `tableEditing`, so that its listeners run after upstream's,
// which on the first move out of the start cell set a one-cell `CellSelection`.
// When the pointer comes back into the table, upstream sets a `CellSelection`
// again, as its drag state lasts until `mouseup`.
export function tableDragPlugin(): Plugin {
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousedown: (view, event): boolean => {
          startDrag(view, event);
          return false;
        },
      },
    },
  });
}

// As upstream finds the cell under the pointer
function cellAt(
  doc: ProseMirrorNode,
  { inside, pos }: { inside: number; pos: number },
): ResolvedPos | null {
  return (
    (inside >= 0 ? cellAround(doc.resolve(inside)) : null) ??
    cellAround(doc.resolve(pos))
  );
}

// Null while the pointer is over the table, where upstream's handling applies.
// Past the editor's top or bottom, the head is clamped to the document's start
// or end.
function headOutsideTable(
  view: EditorView,
  event: MouseEvent,
  tableStart: number,
  tableEnd: number,
): number | null {
  const { doc } = view.state;
  const rect = view.dom.getBoundingClientRect();
  if (event.clientY < rect.top) {
    return Selection.atStart(doc).from;
  }
  if (event.clientY > rect.bottom) {
    return Selection.atEnd(doc).to;
  }
  const left = Math.min(Math.max(event.clientX, rect.left), rect.right);
  const pos = view.posAtCoords({ left, top: event.clientY });
  if (pos === null) {
    return null;
  }
  const $cell = cellAt(doc, pos);
  if (
    ($cell !== null && $cell.pos > tableStart && $cell.pos < tableEnd) ||
    (pos.pos > tableStart && pos.pos < tableEnd)
  ) {
    return null;
  }
  return pos.pos;
}

// No instanceof checks: in an iframe, the target comes from another window than
// the global classes
function inDOMCell(view: EditorView, target: EventTarget | null): boolean {
  for (
    let dom = target as Node | null;
    dom !== null && dom !== view.dom;
    dom = dom.parentNode
  ) {
    if (dom.nodeName === "TD" || dom.nodeName === "TH") {
      return true;
    }
  }
  return false;
}

// The same conditions as upstream's, except a `Shift`-click, which extends an
// existing selection
function startDrag(view: EditorView, startEvent: MouseEvent): void {
  if (
    startEvent.button !== 0 ||
    startEvent.ctrlKey ||
    startEvent.metaKey ||
    startEvent.shiftKey ||
    !inDOMCell(view, startEvent.target)
  ) {
    return;
  }
  const startPos = view.posAtCoords({
    left: startEvent.clientX,
    top: startEvent.clientY,
  });
  const $startCell =
    startPos === null ? null : cellAt(view.state.doc, startPos);
  const depth = $startCell === null ? null : tableDepth($startCell);
  if ($startCell === null || depth === null) {
    return;
  }
  const startDoc = view.state.doc;
  const anchor = $startCell.pos + 1;
  const tableStart = $startCell.before(depth);
  const tableEnd = $startCell.after(depth);
  let lastHead: number | null = null;

  function stop(): void {
    view.root.removeEventListener("mouseup", stop);
    view.root.removeEventListener("dragstart", stop);
    view.root.removeEventListener("mousemove", move as EventListener);
  }

  function move(event: MouseEvent): void {
    if (event.buttons === 0 || view.state.doc !== startDoc) {
      stop();
      return;
    }
    const head = headOutsideTable(view, event, tableStart, tableEnd);
    if (head === null) {
      lastHead = null;
      return;
    }
    if (head === lastHead) {
      return;
    }
    lastHead = head;
    const { doc, tr } = view.state;
    view.dispatch(
      tr.setSelection(
        TextSelection.between(doc.resolve(anchor), doc.resolve(head)),
      ),
    );
  }

  view.root.addEventListener("mouseup", stop);
  view.root.addEventListener("dragstart", stop);
  view.root.addEventListener("mousemove", move as EventListener);
}
