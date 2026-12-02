import type { Parent, Node as UnistNode } from "unist";

// HTML blocks and inline HTML are both `html` nodes in mdast, and
// prosemirror-unified tests a node without its parent, so the parser marks the
// block ones beforehand.
const blockHTMLNodes = new WeakSet<UnistNode>();

const flowContentParents = new Set([
  "blockquote",
  "footnoteDefinition",
  "listItem",
  "root",
]);

export function isBlockHTML(node: UnistNode): boolean {
  return blockHTMLNodes.has(node);
}

// A single function, so that unified registers it once when several extensions
// use it.
export function markBlockHTML(): (tree: UnistNode) => void {
  return markChildren;
}

function markChildren(node: UnistNode): void {
  if (!("children" in node)) {
    return;
  }
  for (const child of (node as Parent).children) {
    if (child.type === "html" && flowContentParents.has(node.type)) {
      blockHTMLNodes.add(child);
    }
    markChildren(child);
  }
}
