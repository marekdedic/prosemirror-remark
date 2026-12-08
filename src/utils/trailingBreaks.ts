import type { PhrasingContent } from "mdast";
import type { Node as ProseMirrorNode } from "prosemirror-model";

// Whether withoutTrailingBreaks leaves the textblock's converted content empty
export function isWrittenEmpty(textblock: ProseMirrorNode): boolean {
  let empty = true;
  textblock.forEach((child) => {
    empty &&=
      child.type.name === "hard_break" &&
      child.marks.every((mark) =>
        ["em", "strikethrough", "strong"].includes(mark.type.name),
      );
  });
  return empty;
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
    if (
      last.type !== "delete" &&
      last.type !== "emphasis" &&
      last.type !== "strong"
    ) {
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
