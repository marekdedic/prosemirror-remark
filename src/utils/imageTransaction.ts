import {
  type EditorState,
  NodeSelection,
  type Transaction,
} from "prosemirror-state";

import {
  type ImageAtSelection,
  imageAtSelection,
  type ImageAttrs,
  imageNodeType,
} from "./imageAtSelection";

// Sets the attributes of the selected image, keeping those left out, or
// inserts an image at an empty caret and selects it. An empty src inserts
// nothing.
export function setImageTransaction(
  state: EditorState,
  attrs: Partial<ImageAttrs>,
  { applies, image }: ImageAtSelection = imageAtSelection(state),
): Transaction | null {
  const type = imageNodeType(state.schema);
  if (type === undefined || !applies) {
    return null;
  }
  const { tr } = state;
  if (image !== null) {
    for (const name of ["src", "alt", "title"] as const) {
      const value = attrs[name];
      if (value !== undefined && image.node.attrs[name] !== value) {
        tr.setNodeAttribute(image.pos, name, value);
      }
    }
    return tr;
  }
  if (attrs.src === undefined || attrs.src === "") {
    return null;
  }
  const { from } = state.selection;
  tr.replaceSelectionWith(
    type.create({
      alt: attrs.alt ?? null,
      src: attrs.src,
      title: attrs.title ?? null,
    }),
  );
  return tr.setSelection(NodeSelection.create(tr.doc, from));
}
