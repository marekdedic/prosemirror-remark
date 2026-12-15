import type { PhrasingContent, TableCell } from "mdast";
import type { Node as UnistNode } from "unist";

import {
  type DOMOutputSpec,
  Fragment,
  type NodeSpec,
  type Node as ProseMirrorNode,
  type Schema,
} from "prosemirror-model";
import { NodeExtension } from "prosemirror-unified";

import { toCellContent } from "../utils/buildTable";
import { tableCellParseRule } from "../utils/tableDOM";
import { isTableHeaderCell } from "../utils/tableHeader";
import { spanAttrs } from "../utils/tableSpans";

export class TableCellExtension extends NodeExtension<TableCell> {
  public override proseMirrorNodeName(): string {
    return "table_cell";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: spanAttrs,
      content: "table_inline*",
      isolating: true,
      parseDOM: [tableCellParseRule],
      tableRole: "cell",
      toDOM: (): DOMOutputSpec => ["td", 0],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    _node: ProseMirrorNode,
    convertedChildren: Array<PhrasingContent>,
  ): Array<TableCell> {
    return [{ children: convertedChildren, type: this.unistNodeName() }];
  }

  public override unistNodeName(): "tableCell" {
    return "tableCell";
  }

  public override unistNodeToProseMirrorNodes(
    _node: TableCell,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return [
      proseMirrorSchema.nodes[this.proseMirrorNodeName()].create(
        null,
        toCellContent(proseMirrorSchema, Fragment.from(convertedChildren)),
      ),
    ];
  }

  public override unistToProseMirrorTest(node: UnistNode): boolean {
    return node.type === this.unistNodeName() && !isTableHeaderCell(node);
  }
}
