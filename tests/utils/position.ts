import type { Node as ProseMirrorNode } from "prosemirror-model";

export function posOf(doc: ProseMirrorNode, text: string): number {
  return find(doc, (node) => node.text?.indexOf(text) ?? -1);
}

export function posOfNode(doc: ProseMirrorNode, name: string): number {
  return find(doc, (node) => (node.type.name === name ? 0 : -1));
}

function find(
  doc: ProseMirrorNode,
  offsetIn: (node: ProseMirrorNode) => number,
): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (found === -1) {
      const offset = offsetIn(node);
      found = offset === -1 ? -1 : pos + offset;
    }
    return found === -1;
  });
  return found;
}
