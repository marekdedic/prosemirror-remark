import type { Html, Link, Text } from "mdast";
import type { Parent, Node as UnistNode } from "unist";

// In a cell, `\|` is a pipe everywhere, but mdast-util-gfm-table only unescapes
// it in inline code, and the parser in what can have escapes. That leaves inline
// HTML and autolinks, which can't.
export function unescapeTablePipes(): (tree: UnistNode) => void {
  return visit;
}

// The text of a link in brackets is followed by at least `](`, and text that
// isn't straight from the source has no position
function isAutolink({ children, position }: Link): boolean {
  const end = position?.end.offset;
  const textEnd = children[children.length - 1]?.position?.end.offset;
  return end !== undefined && textEnd !== undefined && end - textEnd <= 1;
}

function unescapeIn(node: UnistNode): void {
  if (node.type === "html") {
    const html = node as Html;
    html.value = unescapePipes(html.value);
  } else if (node.type === "link" && isAutolink(node as Link)) {
    const link = node as Link;
    link.url = unescapePipes(link.url);
    for (const text of link.children as Array<Text>) {
      text.value = unescapePipes(text.value);
    }
  } else if ("children" in node) {
    (node as Parent).children.forEach(unescapeIn);
  }
}

// As in mdast-util-gfm-table, a backslash before a backslash stays
function unescapePipes(value: string): string {
  return value.replace(/\\[\\|]/gu, (escape) =>
    escape === "\\|" ? "|" : escape,
  );
}

function visit(node: UnistNode): void {
  if (node.type === "tableCell") {
    unescapeIn(node);
  } else if ("children" in node) {
    (node as Parent).children.forEach(visit);
  }
}
