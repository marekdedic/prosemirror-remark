import type { TableCell, TableRow } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Node as UnistNode } from "unist";

import { NodeExtension } from "prosemirror-unified";

import { tableHeaderRowParseRule } from "../utils/tableDOM";
import { isTableHeaderRow } from "../utils/tableHeader";

export class TableHeaderRowExtension extends NodeExtension<TableRow> {
  public override proseMirrorNodeName(): string {
    return "table_header_row";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      // Between isolating cells, prosemirror-gapcursor would allow one, and
      // typing there adds a cell
      allowGapCursor: false,
      content: "table_header+",
      parseDOM: [tableHeaderRowParseRule],
      tableRole: "row",
      toDOM: (): DOMOutputSpec => ["tr", 0],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    _node: ProseMirrorNode,
    convertedChildren: Array<TableCell>,
  ): Array<TableRow> {
    return [{ children: convertedChildren, type: this.unistNodeName() }];
  }

  public override unistNodeName(): "tableRow" {
    return "tableRow";
  }

  public override unistNodeToProseMirrorNodes(
    _node: TableRow,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return [
      proseMirrorSchema.nodes[this.proseMirrorNodeName()].create(
        null,
        convertedChildren,
      ),
    ];
  }

  public override unistToProseMirrorTest(node: UnistNode): boolean {
    return node.type === this.unistNodeName() && isTableHeaderRow(node);
  }
}
