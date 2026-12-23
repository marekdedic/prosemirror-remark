import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import {
  type EditorState,
  Plugin,
  type PluginView,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";

import { fixLoadedDoc } from "../utils/fixLoadedDoc";
import { isTable, tableDepth } from "./tableRole";
import { textOutsideTables } from "./tableSelection";

const normalizedDocs = new WeakSet<ProseMirrorNode>();

// Makes exactly one empty paragraph surround a table at the document's edge, so
// that a selection can be widened past it and the caret can leave it. Markdown
// leaves these paragraphs out.
export function ensureEdgeParagraphs(tr: Transaction): void {
  for (const direction of [1, -1] as const) {
    const { doc } = tr;
    const count = emptyParagraphsBeforeTable(doc, direction);
    if (count === null || count === 1) {
      continue;
    }
    const edge = direction > 0 ? 0 : doc.content.size;
    if (count === 0) {
      tr.insert(edge, doc.type.schema.nodes["paragraph"].create());
    } else {
      // The one next to the table is kept, as the others are further from it
      const surplus = (count - 1) * 2;
      tr.delete(
        Math.min(edge, edge + direction * surplus),
        Math.max(edge, edge + direction * surplus),
      );
    }
  }
}

// Keeps what the schema can't: rectangular tables, text around every table, and
// text selections that don't cross a table's edge or join cells. Null when
// there's nothing to fix.
export function normalize(
  state: EditorState,
  isReadOnly = false,
): Transaction | null {
  const { tr } = state;
  if (!isReadOnly && !normalizedDocs.has(state.doc)) {
    fixRows(tr);
    ensureEdgeParagraphs(tr);
    normalizedDocs.add(tr.doc);
  }
  fixSelection(tr);
  return tr.docChanged || tr.selectionSet ? tr : null;
}

export function tableNormalizePlugin(): Plugin {
  // The plugin can be shared by several views
  const views = new Set<EditorView>();
  const isReadOnly = (doc: ProseMirrorNode): boolean => {
    const showing = [...views].filter((view) => view.state.doc === doc);
    return showing.length > 0 && showing.every((view) => !view.editable);
  };
  return new Plugin({
    appendTransaction: (transactions, _oldState, state): Transaction | null => {
      const docChanged = transactions.some((tr) => tr.docChanged);
      if (!docChanged && !transactions.some((tr) => tr.selectionSet)) {
        return null;
      }
      const tr = normalize(state, !docChanged && isReadOnly(state.doc));
      // The document was loaded like this, so there's nothing to undo to
      return docChanged ? tr : (tr?.setMeta("addToHistory", false) ?? null);
    },
    view: (view): PluginView => {
      views.add(view);
      // Left to the first click, adding a paragraph before a table would move
      // the table from under the pointer, and the click to another cell
      const fixing = fixLoadedDoc(view, normalize);
      return {
        ...fixing,
        destroy: (): void => {
          views.delete(view);
          fixing.destroy?.();
        },
      };
    },
  });
}

function childrenFrom(
  node: ProseMirrorNode,
  direction: -1 | 1,
): Array<ProseMirrorNode> {
  const children = [...node.children];
  return direction < 0 ? children.reverse() : children;
}

// Null if the document's first textblock in the direction isn't in a table.
// Only empty paragraphs directly in the document are skipped.
function emptyParagraphsBeforeTable(
  doc: ProseMirrorNode,
  direction: -1 | 1,
): number | null {
  const blocks = childrenFrom(doc, direction);
  const count = blocks.findIndex(
    (child) => child.type.name !== "paragraph" || child.content.size > 0,
  );
  return count !== -1 &&
    startsWithTable(blocks.slice(count), direction) === true
    ? count
    : null;
}

function fixRows(tr: Transaction): void {
  tr.doc.descendants((table, tablePos) => {
    if (!isTable(table)) {
      return !table.isTextblock;
    }
    const width = table.child(0).childCount;
    table.forEach((row, offset) => {
      const end = tr.mapping.map(tablePos + 1 + offset + row.nodeSize - 1);
      if (row.childCount > width) {
        let size = 0;
        for (let index = width; index < row.childCount; index++) {
          size += row.child(index).nodeSize;
        }
        tr.delete(end - size, end);
      } else if (row.childCount < width) {
        const cell = table.type.schema.nodes["table_cell"];
        tr.insert(
          end,
          Array.from({ length: width - row.childCount }, () => cell.create()),
        );
      }
    });
    return false;
  });
}

// Each end in a table that the other end isn't in moves out of it, away from the
// other end, so that the selection takes in the whole table. This depends only
// on the selection itself: while the mouse is dragged, ProseMirror can read the
// same end inside the table again and again.
function fixSelection(tr: Transaction): void {
  const { doc, selection } = tr;
  if (!(selection instanceof TextSelection)) {
    return;
  }
  const anchor = outsideOtherTables(doc, selection.anchor, selection.head);
  const head = outsideOtherTables(doc, selection.head, anchor);
  const $anchor = doc.resolve(anchor);
  const $head = doc.resolve(head);
  const depth = tableDepth($head);
  // A read-only document can have no text outside its tables to move an end to,
  // so the ends can still be in two tables
  if (
    depth !== null &&
    tableDepth($anchor) === depth &&
    $anchor.before(depth) === $head.before(depth) &&
    !$anchor.sameParent($head)
  ) {
    tr.setSelection(
      new CellSelection(
        doc.resolve($anchor.before(depth + 2)),
        doc.resolve($head.before(depth + 2)),
      ),
    );
  } else if (anchor !== selection.anchor || head !== selection.head) {
    tr.setSelection(TextSelection.create(doc, anchor, head));
  }
}

function outsideOtherTables(
  doc: ProseMirrorNode,
  pos: number,
  other: number,
): number {
  const $pos = doc.resolve(pos);
  const depth = tableDepth($pos);
  if (
    depth === null ||
    (other > $pos.before(depth) && other < $pos.after(depth))
  ) {
    return pos;
  }
  return (
    (pos < other
      ? textOutsideTables(doc, $pos.before(depth), -1)
      : textOutsideTables(doc, $pos.after(depth), 1)
    )?.pos ?? pos
  );
}

// Whether the first textblock is in a table, or null if there's no textblock
function startsWithTable(
  blocks: ReadonlyArray<ProseMirrorNode>,
  direction: -1 | 1,
): boolean | null {
  for (const block of blocks) {
    if (isTable(block) || block.isTextblock) {
      return isTable(block);
    }
    const result = startsWithTable(childrenFrom(block, direction), direction);
    if (result !== null) {
      return result;
    }
  }
  return null;
}
