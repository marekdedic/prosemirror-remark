import type { Command, EditorState, Transaction } from "prosemirror-state";

// A command that applies where `build` returns a transaction. One that changes
// nothing isn't dispatched, as a toolbar mustn't create empty undo steps.
export function transactionCommand(
  build: (state: EditorState) => Transaction | null,
): Command {
  return (state, dispatch): boolean => {
    const tr = build(state);
    if (tr?.docChanged === true) {
      dispatch?.(tr);
    }
    return tr !== null;
  };
}
