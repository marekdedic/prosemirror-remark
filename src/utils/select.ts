import type { Selection, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

export function select(
  view: EditorView,
  selection: Selection,
  tr: Transaction = view.state.tr,
): void {
  view.dispatch(tr.setSelection(selection).scrollIntoView());
}
