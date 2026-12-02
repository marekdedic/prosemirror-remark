import type {
  NodeType,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";

import { type EditorState, NodeSelection } from "prosemirror-state";

import { isCodeMarkType } from "./hasCodeMark";

export interface ImageAtSelection {
  // Whether an image can be set at the selection
  applies: boolean;
  image: { node: ProseMirrorNode; pos: number } | null;
}

export interface ImageAttrs {
  alt: string | null;
  src: string;
  title: string | null;
}

// The selected image, or whether one can be inserted at an empty caret: where
// the parent takes one and no code mark applies, as an image in inline code
// serializes to an empty code span
export function imageAtSelection(state: EditorState): ImageAtSelection {
  const type = imageNodeType(state.schema);
  const { selection } = state;
  if (type === undefined) {
    return { applies: false, image: null };
  }
  if (selection instanceof NodeSelection) {
    return selection.node.type === type
      ? { applies: true, image: { node: selection.node, pos: selection.from } }
      : { applies: false, image: null };
  }
  if (!selection.empty) {
    return { applies: false, image: null };
  }
  const { $from } = selection;
  const marks = state.storedMarks ?? $from.marks();
  return {
    applies:
      $from.parent.canReplaceWith($from.index(), $from.index(), type) &&
      !marks.some((mark) => isCodeMarkType(mark.type)),
    image: null,
  };
}

export function imageNodeType(schema: Schema): NodeType | undefined {
  return schema.nodes["image"];
}
