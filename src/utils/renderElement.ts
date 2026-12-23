import type { EditorView } from "prosemirror-view";

import { type DOMOutputSpec, DOMSerializer } from "prosemirror-model";

// In the document of the editor, which may be in another window, e.g. an iframe
export function renderElement(
  view: EditorView,
  spec: DOMOutputSpec,
): HTMLElement {
  return DOMSerializer.renderSpec(view.dom.ownerDocument, spec).dom;
}
