import type { Delete, Emphasis, PhrasingContent, Strong } from "mdast";
import type { Node as ProseMirrorNode } from "prosemirror-model";

// The mdast attention types a trailing break is taken out of, and the
// ProseMirror marks they're converted from
const attentionMarks: Record<string, string> = {
  delete: "strikethrough",
  emphasis: "em",
  strong: "strong",
};

// Whether withoutTrailingBreaks leaves the textblock's converted content empty
export function isWrittenEmpty(textblock: ProseMirrorNode): boolean {
  return writtenInlines(textblock).length === 0;
}

// A hard break at the end of a block is a literal backslash in CommonMark.
// mdast-util-to-markdown writes a break at the end of attention after its
// closing delimiter, so such a break can end the block as well.
export function withoutTrailingBreaks(
  nodes: Array<PhrasingContent>,
): Array<PhrasingContent> {
  const result = [...nodes];
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (last.type === "break") {
      result.pop();
      continue;
    }
    if (!isAttention(last)) {
      break;
    }
    const children = withoutTrailingBreaks(last.children);
    if (children.length === last.children.length) {
      break;
    }
    result.pop();
    if (children.length > 0) {
      result.push({ ...last, children });
      break;
    }
  }
  return result;
}

// The textblock's content that withoutTrailingBreaks leaves when converted
export function writtenInlines(
  textblock: ProseMirrorNode,
): ReadonlyArray<ProseMirrorNode> {
  const inlines = [...textblock.children];
  while (inlines.length > 0 && isTrailingBreak(inlines[inlines.length - 1])) {
    inlines.pop();
  }
  return inlines;
}

function isAttention(
  node: PhrasingContent,
): node is Delete | Emphasis | Strong {
  return Object.keys(attentionMarks).includes(node.type);
}

function isTrailingBreak(node: ProseMirrorNode): boolean {
  return (
    node.type.name === "hard_break" &&
    node.marks.every((mark) =>
      Object.values(attentionMarks).includes(mark.type.name),
    )
  );
}
