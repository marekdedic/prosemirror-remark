import type { Node as ProseMirrorNode, ResolvedPos } from "prosemirror-model";

export function isTable(node: ProseMirrorNode): boolean {
  return node.type.spec["tableRole"] === "table";
}

export function tableDepth($pos: ResolvedPos): number | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (isTable($pos.node(depth))) {
      return depth;
    }
  }
  return null;
}
