import type { EditorView } from "prosemirror-view";

import { focusControlInput } from "../controls/nodeViewControl";
import { isRightToLeft } from "../utils/isRightToLeft";

// Where the caret goes in a field that gets the focus: the start or the end of
// its text, or for an arrow key, the field's edge on the side the key comes
// from, which depends on the field's own direction
export type CodeBlockFieldCaret = "ArrowLeft" | "ArrowRight" | "end" | "start";

// Returns whether the field took the focus
export function focusCodeBlockField(
  view: EditorView,
  input: HTMLInputElement,
  caret: CodeBlockFieldCaret,
): boolean {
  if (!focusControlInput(view, input)) {
    return false;
  }
  const atStart =
    caret === "ArrowLeft" || caret === "ArrowRight"
      ? (caret === "ArrowRight") !== isRightToLeft(input)
      : caret === "start";
  const offset = atStart ? 0 : input.value.length;
  input.setSelectionRange(offset, offset);
  return true;
}
