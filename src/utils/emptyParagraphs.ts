import type { RootContent } from "mdast";

export function isEmptyParagraph(node: RootContent): boolean {
  return node.type === "paragraph" && node.children.length === 0;
}

// Markdown can't write empty paragraphs, only blank lines, which don't separate
// lists. mdast-util-to-markdown only gives two lists different markers, which
// do, when they directly follow each other.
export function withoutEmptyParagraphsBetweenLists<T extends RootContent>(
  children: Array<T>,
): Array<T> {
  const result: Array<T> = [];
  let pending: Array<T> = [];
  let previousType: string | null = null;
  for (const child of children) {
    if (isEmptyParagraph(child)) {
      pending.push(child);
      continue;
    }
    if (child.type !== "list" || previousType !== "list") {
      result.push(...pending);
    }
    result.push(child);
    pending = [];
    previousType = child.type;
  }
  return [...result, ...pending];
}
