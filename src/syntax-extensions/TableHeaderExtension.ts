import type { AlignType, PhrasingContent, TableCell } from "mdast";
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
import { isTableAlign } from "../utils/tableAlign";
import { tableHeaderParseRule } from "../utils/tableDOM";
import { isTableHeaderCell, tableHeaderAlign } from "../utils/tableHeader";
import { spanAttrs } from "../utils/tableSpans";

export class TableHeaderExtension extends NodeExtension<TableCell> {
  public override proseMirrorNodeName(): string {
    return "table_header";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: {
        ...spanAttrs,
        align: {
          default: null,
          validate: (value: unknown): void => {
            if (!isTableAlign(value)) {
              throw new RangeError("Invalid column alignment");
            }
          },
        },
      },
      content: "table_inline*",
      isolating: true,
      parseDOM: [tableHeaderParseRule],
      tableRole: "header_cell",
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => [
        "th",
        { align: node.attrs["align"] as AlignType },
        0,
      ],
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
    node: TableCell,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return [
      proseMirrorSchema.nodes[this.proseMirrorNodeName()].create(
        { align: tableHeaderAlign(node) },
        toCellContent(proseMirrorSchema, Fragment.from(convertedChildren)),
      ),
    ];
  }

  public override unistToProseMirrorTest(node: UnistNode): boolean {
    return node.type === this.unistNodeName() && isTableHeaderCell(node);
  }
}
