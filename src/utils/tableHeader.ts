import type { AlignType, Table, TableCell, TableRow } from "mdast";
import type { Parent, Node as UnistNode } from "unist";

// Header and body rows have the same mdast type, and prosemirror-unified tests
// a node without its parent, so the parser marks the header ones beforehand.
const headerAligns = new WeakMap<UnistNode, AlignType>();
const headerRows = new WeakSet<UnistNode>();

export function isTableHeaderCell(node: UnistNode): boolean {
  return headerAligns.has(node);
}

export function isTableHeaderRow(node: UnistNode): boolean {
  return headerRows.has(node);
}

export function markTableHeaders(): (tree: UnistNode) => void {
  return markChildren;
}

export function tableHeaderAlign(node: TableCell): AlignType {
  return headerAligns.get(node) ?? null;
}

function markChildren(node: UnistNode): void {
  if (node.type === "table") {
    const { align, children } = node as Table;
    const header = children[0] as TableRow | undefined;
    if (header !== undefined) {
      headerRows.add(header);
      header.children.forEach((cell, index) => {
        headerAligns.set(cell, align?.[index] ?? null);
      });
    }
  } else if ("children" in node) {
    (node as Parent).children.forEach(markChildren);
  }
}
