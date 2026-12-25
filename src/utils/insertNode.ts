import type { NodeType, Node as ProseMirrorNode } from "prosemirror-model";

import {
  AllSelection,
  type EditorState,
  NodeSelection,
  type Transaction,
} from "prosemirror-state";

// ProseMirror fits a node that isn't allowed where it's inserted by splitting
// or wrapping what's around it, even through an isolating node such as a table
// cell. Commands that insert a node check these first.

// Whether a block can replace the selection: where a block can go, or by
// splitting the selection's textblock
export function canInsertBlock(
  { selection: { $from } }: EditorState,
  type: NodeType,
): boolean {
  const { parent } = $from;
  if (!parent.isTextblock) {
    return parent.canReplaceWith($from.index(), $from.index(), type);
  }
  return (
    parent.type.spec.isolating !== true &&
    parent.type.spec.code !== true &&
    $from
      .node(-1)
      .canReplaceWith($from.indexAfter(-1), $from.indexAfter(-1), type)
  );
}

export function canInsertInline(
  { selection }: EditorState,
  type: NodeType,
): boolean {
  const { $from } = selection;
  return (
    // Replaced with a new textblock
    selection instanceof AllSelection ||
    ($from.parent.inlineContent &&
      $from.parent.canReplaceWith($from.index(), $from.index(), type))
  );
}

// Replaces the selection with the block, where `canInsertBlock` allows it, and
// returns its position. An empty textblock is replaced, any other is split,
// except at its edges.
export function insertBlock(tr: Transaction, node: ProseMirrorNode): number {
  if (tr.selection instanceof NodeSelection && tr.selection.node.isBlock) {
    const { from, to } = tr.selection;
    tr.replaceWith(from, to, node);
    return from;
  }
  const { from, to } = tr.selection;
  const before = tr.mapping.maps.length;
  tr.deleteSelection();
  // When whole blocks are deleted, the selection moves to the nearest text,
  // which can be inside a table. The range left in their place is empty, or has
  // what ProseMirror filled a parent that can't be empty with.
  const deletion = tr.mapping.slice(before);
  const $start = tr.doc.resolve(deletion.map(from, -1));
  const $end = tr.doc.resolve(deletion.map(to, 1));
  if (
    !$start.parent.isTextblock &&
    $start.sameParent($end) &&
    $start.parent.canReplaceWith($start.index(), $end.index(), node.type)
  ) {
    tr.replaceWith($start.pos, $end.pos, node);
    return $start.pos;
  }
  const { $from } = tr.selection;
  if (!$from.parent.isTextblock) {
    tr.insert($from.pos, node);
    return $from.pos;
  }
  const container = $from.node(-1);
  const index = $from.index(-1);
  const empty = $from.parent.content.size === 0;
  if (
    $from.parentOffset === 0 &&
    container.canReplaceWith(index, empty ? index + 1 : index, node.type)
  ) {
    const start = $from.before();
    tr.replaceWith(start, empty ? $from.after() : start, node);
    return start;
  }
  if ($from.parentOffset < $from.parent.content.size) {
    tr.split($from.pos);
  }
  tr.insert($from.pos + 1, node);
  return $from.pos + 1;
}
