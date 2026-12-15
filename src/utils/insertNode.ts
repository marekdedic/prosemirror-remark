import type { NodeType } from "prosemirror-model";

import { AllSelection, type EditorState } from "prosemirror-state";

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
