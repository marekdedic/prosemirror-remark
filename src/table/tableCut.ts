import type { EditorState, Selection, Transaction } from "prosemirror-state";

import { CellSelection } from "prosemirror-tables";

// Keeps the cells selected after they're cut, as deleting them does.
// ProseMirror leaves a caret in the last selected one, so pasting them back
// would start there.
export function keepCutCells(
  transactions: ReadonlyArray<Transaction>,
  oldState: EditorState,
  state: EditorState,
): Transaction | null {
  if (
    !(oldState.selection instanceof CellSelection) ||
    !transactions.some((tr) => tr.getMeta("uiEvent") === "cut")
  ) {
    return null;
  }
  const selection = transactions.reduce<Selection>(
    (mapped, tr) => mapped.map(tr.doc, tr.mapping),
    oldState.selection,
  );
  return selection instanceof CellSelection
    ? state.tr.setSelection(selection)
    : null;
}
