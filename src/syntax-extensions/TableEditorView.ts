import type { AlignType } from "mdast";
import type { EditorView } from "prosemirror-view";

import {
  type Command,
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";

import type { Texts } from "../texts";
import type { BlockBox, PopoverBlock } from "../utils/popoverPosition";

import { EditorPopover } from "../utils/EditorPopover";
import { isRightToLeft } from "../utils/isRightToLeft";
import { focusControlInput } from "../utils/nodeViewControl";
import {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAfter,
  addTableRowBefore,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  setTableColumnAlign,
} from "../utils/tableCommands";
import { isTable } from "../utils/tableRole";
import { type CellRect, cellRect } from "../utils/tableSelection";

interface Control {
  button: HTMLButtonElement;
  command(): Command;
}

// The popover of each editor, for openTableEditor
const tableEditors = new WeakMap<EditorView, TableEditorView>();

const tableEditorKey = new PluginKey("prosemirrorRemarkTableEditor");

export class TableEditorView extends EditorPopover {
  private readonly aligns: Array<{
    align: AlignType;
    button: HTMLButtonElement;
  }>;
  // In the order of the DOM, which the focus moves along
  private readonly controls: Array<Control> = [];
  // The cells with the selection, as of the last render. Only kept up to date
  // while the editor or the popover has the focus.
  private rect: CellRect | null = null;

  public constructor(view: EditorView, texts: Texts) {
    super(view, "prosemirror-remark-table-editor", texts.tableEditor);
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;

    this.dom.appendChild(
      this.button("row-add-above", texts.tableRowAddAbove, addTableRowBefore),
    );
    this.dom.appendChild(
      this.button("row-add-below", texts.tableRowAddBelow, addTableRowAfter),
    );
    this.dom.appendChild(
      this.button("row-delete", texts.tableRowDelete, deleteTableRow),
    );
    // Columns go from right to left in a right-to-left table
    this.dom.appendChild(
      this.button("column-add-left", texts.tableColumnAddLeft, () =>
        this.rightToLeft() ? addTableColumnAfter() : addTableColumnBefore(),
      ),
    );
    this.dom.appendChild(
      this.button("column-add-right", texts.tableColumnAddRight, () =>
        this.rightToLeft() ? addTableColumnBefore() : addTableColumnAfter(),
      ),
    );
    this.dom.appendChild(
      this.button("column-delete", texts.tableColumnDelete, deleteTableColumn),
    );

    const align = doc.createElement("span");
    align.setAttribute("class", "prosemirror-remark-table-editor-align");
    align.setAttribute("role", "group");
    align.setAttribute("aria-label", texts.tableAlign);
    this.aligns = (
      [
        [null, texts.tableAlignNone],
        ["left", texts.tableAlignLeft],
        ["center", texts.tableAlignCenter],
        ["right", texts.tableAlignRight],
      ] as const
    ).map(([value, text]) => {
      const button = this.button(null, text, () => setTableColumnAlign(value));
      align.appendChild(button);
      return { align: value, button };
    });
    this.dom.appendChild(align);

    const remove = this.button("delete", texts.tableDelete, deleteTable);
    // The table and the popover with it are gone
    remove.addEventListener("click", () => {
      this.returnFocus();
    });
    this.dom.appendChild(remove);

    tableEditors.set(view, this);
    this.render();
  }

  public static forView(view: EditorView): TableEditorView | undefined {
    return tableEditors.get(view);
  }

  public override destroy(): void {
    if (tableEditors.get(this.view) === this) {
      tableEditors.delete(this.view);
    }
    super.destroy();
  }

  // Above the table rather than the cell, clear of the link and image popovers
  // for its content
  protected anchor(state: EditorState): number {
    return this.rect?.tablePos ?? state.selection.from;
  }

  protected applies(): boolean {
    return this.rect !== null;
  }

  // The anchor is the table's top edge, so below it would cover the header
  // row. Over a tall table, it keeps the line being edited clear.
  protected override block(): PopoverBlock | undefined {
    const dom =
      this.rect === null ? null : this.view.nodeDOM(this.rect.tablePos);
    return dom !== null && dom.nodeType === dom.ELEMENT_NODE
      ? { element: dom as Element, keepClear: this.headBox() }
      : undefined;
  }

  protected clearTarget(): void {
    this.rect = null;
  }

  protected findTarget(state: EditorState): void {
    this.rect = cellRect(state);
  }

  protected firstControl(): HTMLButtonElement | null {
    const button =
      this.controls.find((control) => this.enabled(control))?.button ?? null;
    // The controls may not have been rendered for the state yet, as while the
    // focus moves off one that's lost it
    if (button !== null) {
      button.disabled = false;
    }
    return button;
  }

  protected override forget(): void {
    // Nothing is edited across transactions
  }

  protected override handleShortcut(): boolean {
    return false;
  }

  protected loses(active: Element | null): boolean {
    const control = this.controls.find(({ button }) => button === active);
    return control !== undefined && !this.enabled(control);
  }

  // The next enabled control takes the focus, or the previous one at the end
  protected override moveFocusFrom(active: Element | null): boolean {
    const index = this.controls.findIndex(({ button }) => button === active);
    const candidates = [
      ...this.controls.slice(index + 1),
      ...this.controls.slice(0, Math.max(index, 0)).reverse(),
    ];
    for (const control of candidates) {
      if (this.enabled(control)) {
        // The controls haven't been rendered for the state yet
        control.button.disabled = false;
        if (focusControlInput(this.view, control.button)) {
          return true;
        }
      }
    }
    return false;
  }

  protected renderFields(changed: boolean): void {
    if (!changed) {
      return;
    }
    for (const control of this.controls) {
      control.button.disabled = !this.enabled(control);
    }
    const header = this.rect?.table.child(0);
    for (const { align, button } of this.aligns) {
      let pressed = this.rect !== null;
      for (
        let column = this.rect?.left ?? 0;
        pressed && column < (this.rect?.right ?? 0);
        column++
      ) {
        pressed = header?.child(column).attrs["align"] === align;
      }
      button.setAttribute("aria-pressed", String(pressed));
    }
  }

  protected showsUnfocused(): boolean {
    return this.rect !== null;
  }

  private button(
    className: string | null,
    text: string,
    command: () => Command,
  ): HTMLButtonElement {
    const button = this.view.dom.ownerDocument.createElement("button");
    button.setAttribute("type", "button");
    if (className !== null) {
      button.setAttribute(
        "class",
        `prosemirror-remark-table-editor-${className}`,
      );
    }
    button.textContent = text;
    button.addEventListener("click", () => {
      if (this.view.editable) {
        command()(this.view.state, this.view.dispatch, this.view);
      }
    });
    this.controls.push({ button, command });
    return button;
  }

  private enabled(control: Control): boolean {
    return this.view.editable && control.command()(this.view.state);
  }

  // The line with the selection's head, or the head cell of selected cells
  private headBox(): BlockBox | null {
    const { selection } = this.view.state;
    if (selection instanceof NodeSelection && isTable(selection.node)) {
      return null;
    }
    if (selection instanceof CellSelection) {
      const dom = this.view.nodeDOM(selection.$headCell.pos);
      if (dom === null || dom.nodeType !== dom.ELEMENT_NODE) {
        return null;
      }
      const { bottom, top } = (dom as Element).getBoundingClientRect();
      return { bottom, top };
    }
    const { bottom, top } = this.view.coordsAtPos(selection.head);
    return { bottom, top };
  }

  private rightToLeft(): boolean {
    const dom =
      this.rect === null ? null : this.view.nodeDOM(this.rect.tablePos);
    return dom !== null && isRightToLeft(dom);
  }
}

export function hasTableEditor(state: EditorState): boolean {
  return tableEditorKey.get(state) !== undefined;
}

export function tableEditorPlugin(texts: Texts): Plugin {
  return new Plugin({
    key: tableEditorKey,
    view: (view): TableEditorView => new TableEditorView(view, texts),
  });
}
