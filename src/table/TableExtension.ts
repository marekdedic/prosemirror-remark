import type { AlignType, Table, TableRow } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
  Slice,
} from "prosemirror-model";

import { gfmTableFromMarkdown, gfmTableToMarkdown } from "mdast-util-gfm-table";
import { gfmTable } from "micromark-extension-gfm-table";
import { type Command, Plugin } from "prosemirror-state";
import { tableEditing } from "prosemirror-tables";
import { type Extension, NodeExtension } from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import { openPopover } from "../controls/openPopover";
import { ParagraphExtension } from "../extensions/ParagraphExtension";
import { resolveTexts, type Texts } from "../texts";
import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { buildTable } from "./buildTable";
import { displayWidth } from "./displayWidth";
import { tableAlignPlugin } from "./tableAlign";
import { TableCellExtension } from "./TableCellExtension";
import { keepCutCells } from "./tableCut";
import { tableParseRules } from "./tableDOM";
import { tableDOMChangePlugin } from "./tableDOMChange";
import { tableDragPlugin } from "./tableDrag";
import { handleTableDrop } from "./tableDrop";
import { tableEditorKey, tableEditorPlugin } from "./TableEditorView";
import { unescapeTablePipes } from "./tableEscapes";
import { markTableHeaders } from "./tableHeader";
import { TableHeaderExtension } from "./TableHeaderExtension";
import { TableHeaderRowExtension } from "./TableHeaderRowExtension";
import { tableInputRule } from "./tableInput";
import { handleTableKey } from "./tableKeys";
import { tableToMarkdown } from "./tableMarkdown";
import { tableNormalizePlugin } from "./tableNormalize";
import { handleTablePaste } from "./tablePaste";
import { TableRowExtension } from "./TableRowExtension";
import { cellRect } from "./tableSelection";
import { parseTabSeparated } from "./tabSeparated";

export {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAfter,
  addTableRowBefore,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  insertTable,
  setTableColumnAlign,
} from "./tableCommands";

export interface TableExtensionOptions {
  /**
   * Whether to show the popover for editing the table with the selection.
   * Defaults to `true`.
   */
  editor?: boolean;
  /**
   * The text of the table editor. Leaving out a key keeps its English default.
   */
  texts?: Partial<Texts>;
}

export class TableExtension extends NodeExtension<Table> {
  private readonly editor: boolean;
  private readonly texts: Texts;

  public constructor(options: TableExtensionOptions = {}) {
    super();
    this.editor = options.editor ?? true;
    this.texts = resolveTexts(options.texts);
  }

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

  public override proseMirrorInputRules(): Array<InputRule> {
    return [tableInputRule()];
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

  public override proseMirrorPlugins(
    proseMirrorSchema: Schema<string, string>,
  ): Array<Plugin> {
    return [
      tableNormalizePlugin(),
      tableDOMChangePlugin(proseMirrorSchema),
      new Plugin({
        appendTransaction: keepCutCells,
        props: {
          // ProseMirror goes on to the next parser after a null, but its types
          // don't have it
          clipboardTextParser: parseTabSeparated as unknown as (
            ...args: Parameters<typeof parseTabSeparated>
          ) => Slice,
          handleDrop: handleTableDrop,
          handleKeyDown: handleTableKey,
          handlePaste: handleTablePaste,
        },
      }),
      tableAlignPlugin(),
      tableEditing({ allowTableNodeSelection: true }),
      tableDragPlugin(),
      ...(this.editor ? [tableEditorPlugin(this.texts)] : []),
    ];
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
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

/**
 * Focuses the table popover's first enabled control. Doesn't apply outside a
 * table, when the popover is turned off or the editor isn't editable. Without a
 * view, only whether the selection is in a table is checked, as menus do.
 */
export function openTableEditor(): Command {
  return openPopover(
    tableEditorKey,
    "prosemirror-remark-table-editor",
    (state) => cellRect(state) !== null,
  );
}
