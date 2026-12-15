import type { AlignType, Table, TableRow } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Processor } from "unified";
import type { Node as UnistNode } from "unist";

import { gfmTableFromMarkdown, gfmTableToMarkdown } from "mdast-util-gfm-table";
import { gfmTable } from "micromark-extension-gfm-table";
import { Plugin } from "prosemirror-state";
import { tableEditing } from "prosemirror-tables";
import { type Extension, NodeExtension } from "prosemirror-unified";

import { buildTable } from "../utils/buildTable";
import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { displayWidth } from "../utils/displayWidth";
import { tableAlignPlugin } from "../utils/tableAlign";
import { keepCutCells } from "../utils/tableCut";
import { tableParseRules } from "../utils/tableDOM";
import { unescapeTablePipes } from "../utils/tableEscapes";
import { markTableHeaders } from "../utils/tableHeader";
import { handleTableKey } from "../utils/tableKeys";
import { tableToMarkdown } from "../utils/tableMarkdown";
import { tableNormalizePlugin } from "../utils/tableNormalize";
import { handleTablePaste } from "../utils/tablePaste";
import { ParagraphExtension } from "./ParagraphExtension";
import { TableCellExtension } from "./TableCellExtension";
import { TableHeaderExtension } from "./TableHeaderExtension";
import { TableHeaderRowExtension } from "./TableHeaderRowExtension";
import { TableRowExtension } from "./TableRowExtension";

export class TableExtension extends NodeExtension<Table> {
  public override dependencies(): Array<Extension> {
    return [
      new ParagraphExtension(),
      // TableHeaderRowExtension needs to come before TableRowExtension:
      // prosemirror-tables creates new rows from the last type of a row.
      new TableHeaderRowExtension(),
      new TableRowExtension(),
      new TableHeaderExtension(),
      new TableCellExtension(),
    ];
  }

  public override proseMirrorNodeName(): string {
    return "table";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      content: "table_header_row table_row*",
      group: "block",
      isolating: true,
      parseDOM: tableParseRules,
      tableRole: "table",
      toDOM: (): DOMOutputSpec => [
        "table",
        { class: "prosemirror-remark-table" },
        ["tbody", 0],
      ],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
    convertedChildren: Array<TableRow>,
  ): Array<Table> {
    const align = node
      .child(0)
      .children.map((cell) => cell.attrs["align"] as AlignType);
    return [
      {
        align,
        // Written as it would be read, without the cells past the header's
        // width
        children: convertedChildren.map((row) => ({
          ...row,
          children: row.children.slice(0, align.length),
        })),
        type: this.unistNodeName(),
      },
    ];
  }

  public override proseMirrorPlugins(): Array<Plugin> {
    return [
      tableNormalizePlugin(),
      new Plugin({
        appendTransaction: keepCutCells,
        props: { handleKeyDown: handleTableKey, handlePaste: handleTablePaste },
      }),
      tableAlignPlugin(),
      tableEditing({ allowTableNodeSelection: true }),
    ];
  }

  public override unifiedInitializationHook(
    processor: Processor<UnistNode, UnistNode, UnistNode, UnistNode, string>,
  ): Processor<UnistNode, UnistNode, UnistNode, UnistNode, string> {
    return processor
      .use(markTableHeaders)
      .use(unescapeTablePipes)
      .use(
        buildUnifiedExtension(
          [gfmTable()],
          [gfmTableFromMarkdown()],
          [
            gfmTableToMarkdown({
              stringLength: displayWidth,
              tableCellPadding: true,
              tablePipeAlign: true,
            }),
            tableToMarkdown,
          ],
        ),
      );
  }

  public override unistNodeName(): "table" {
    return "table";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Table,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return [
      buildTable(
        proseMirrorSchema,
        convertedChildren.map((row) =>
          row.children.map((cell) => ({
            align: cell.attrs["align"] as AlignType | undefined,
            content: cell.content,
          })),
        ),
        convertedChildren[0].childCount,
      ),
    ];
  }
}
