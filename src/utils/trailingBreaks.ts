import type { PhrasingContent } from "mdast";

// A hard break at the end of a block is a literal backslash in CommonMark.
export function withoutTrailingBreaks(
  nodes: Array<PhrasingContent>,
): Array<PhrasingContent> {
  const result = [...nodes];
  while (result.length > 0 && result[result.length - 1].type === "break") {
    result.pop();
  }
  return result;
}
