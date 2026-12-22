import { history, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { NodeSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { describe, expect, test } from "vitest";

import { LinkExtension } from "../../src/syntax-extensions/LinkExtension";
import {
  openTableEditor,
  TableExtension,
} from "../../src/syntax-extensions/TableExtension";
import {
  type NodeViewFixture,
  pressKey,
  renderNodeView,
} from "../utils/node-view";

const markdown = "x\n\n| a  | b |\n| :- | - |\n| c  | d |\n\ny\n";

function alignButton(fx: NodeViewFixture, text: string): HTMLButtonElement {
  const found = Array.from(
    popover(fx).querySelectorAll(
      ".prosemirror-remark-table-editor-align > button",
    ),
  ).find((element) => element.textContent === text);
  if (!(found instanceof HTMLButtonElement)) {
    throw new Error(`There's no ${text} button`);
  }
  return found;
}

function button(fx: NodeViewFixture, name: string): HTMLButtonElement {
  const found = popover(fx).querySelector(
    `.prosemirror-remark-table-editor-${name}`,
  );
  if (!(found instanceof HTMLButtonElement)) {
    throw new Error(`There's no ${name} button`);
  }
  return found;
}

function disabled(fx: NodeViewFixture): Array<string> {
  return Array.from(
    popover(fx).querySelectorAll("button:disabled"),
    (element) => element.className,
  );
}

function popover(fx: NodeViewFixture): HTMLElement {
  const found = fx.view.dom.parentElement?.querySelector(
    ".prosemirror-remark-table-editor",
  );
  if (!(found instanceof HTMLElement)) {
    throw new Error("There's no table popover");
  }
  return found;
}

function pressed(fx: NodeViewFixture): Array<string | null> {
  return Array.from(
    popover(fx).querySelectorAll('[aria-pressed="true"]'),
    (element) => element.textContent,
  );
}

function render(
  selection: number,
  source = markdown,
  editorProps: { editable?(): boolean } = {},
  extension = new TableExtension(),
): NodeViewFixture {
  const fx = renderNodeView(extension, source, [new LinkExtension()], {
    ...editorProps,
    plugins: [history(), keymap({ "Mod-z": undo })],
  });
  fx.view.focus();
  fx.editor.setSelection(selection);
  return fx;
}

describe("TableEditorView", () => {
  describe("rendering", () => {
    test("renders the popover after the editor", () => {
      const fx = render(6);

      expect(popover(fx).parentElement).toBe(fx.view.dom.parentElement);
      expect(popover(fx).className).toBe("prosemirror-remark-table-editor");
      expect(popover(fx).getAttribute("role")).toBe("group");
      expect(popover(fx).getAttribute("aria-label")).toBe("Table");
    });

    test("groups the buttons under labels", () => {
      const fx = render(6);

      expect(
        Array.from(popover(fx).children, (child) => {
          const labelledBy = child.getAttribute("aria-labelledby");
          return [
            child.className,
            child.getAttribute("role"),
            labelledBy === null
              ? null
              : document.getElementById(labelledBy)?.textContent,
          ];
        }),
      ).toStrictEqual([
        ["prosemirror-remark-table-editor-heading", null, null],
        ["prosemirror-remark-table-editor-row", "group", "Row:"],
        ["prosemirror-remark-table-editor-column", "group", "Column:"],
        ["prosemirror-remark-table-editor-align", "group", "Align:"],
        ["prosemirror-remark-table-editor-delete", null, null],
      ]);
      expect(
        popover(fx).querySelector(".prosemirror-remark-table-editor-row-label")
          ?.parentElement,
      ).toBe(popover(fx).querySelector(".prosemirror-remark-table-editor-row"));
    });

    test("renders the buttons", () => {
      const fx = render(6);

      expect(
        Array.from(popover(fx).querySelectorAll("button"), (element) => [
          element.parentElement?.className,
          element.className,
          element.textContent,
          element.getAttribute("aria-label"),
          element.type,
        ]),
      ).toStrictEqual([
        [
          "prosemirror-remark-table-editor-row",
          "prosemirror-remark-table-editor-row-add-above",
          "Add above",
          "Add row above",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-row",
          "prosemirror-remark-table-editor-row-add-below",
          "Add below",
          "Add row below",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-row",
          "prosemirror-remark-table-editor-row-delete",
          "Delete",
          "Delete row",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-column",
          "prosemirror-remark-table-editor-column-add-left",
          "Add left",
          "Add column left",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-column",
          "prosemirror-remark-table-editor-column-add-right",
          "Add right",
          "Add column right",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-column",
          "prosemirror-remark-table-editor-column-delete",
          "Delete",
          "Delete column",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-align",
          "",
          "None",
          "Align none",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-align",
          "",
          "Left",
          "Align left",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-align",
          "",
          "Center",
          "Align center",
          "button",
        ],
        [
          "prosemirror-remark-table-editor-align",
          "",
          "Right",
          "Align right",
          "button",
        ],
        [
          "prosemirror-remark-table-editor",
          "prosemirror-remark-table-editor-delete",
          "Delete table",
          null,
          "button",
        ],
      ]);
    });

    test("gives the labels unique ids", () => {
      const first = render(6);
      const second = render(6);
      const ids = [first, second].flatMap((fx) =>
        Array.from(
          popover(fx).querySelectorAll("[id]"),
          (element) => element.id,
        ),
      );

      expect(ids).toHaveLength(6);
      expect(new Set(ids).size).toBe(6);
    });

    test("uses the texts", () => {
      const fx = render(
        6,
        markdown,
        {},
        new TableExtension({
          texts: {
            tableEditor: "Tabulka",
            tableRow: "Řádek:",
            tableRowDelete: "Smazat",
            tableRowDeleteAriaLabel: "Smazat řádek",
          },
        }),
      );

      expect(popover(fx).getAttribute("aria-label")).toBe("Tabulka");
      expect(
        popover(fx).querySelector(".prosemirror-remark-table-editor-row-label")
          ?.textContent,
      ).toBe("Řádek:");
      expect(button(fx, "row-delete").textContent).toBe("Smazat");
      expect(button(fx, "row-delete").getAttribute("aria-label")).toBe(
        "Smazat řádek",
      );
    });

    test("names a group without a visible label by its aria label", () => {
      const fx = render(
        6,
        markdown,
        {},
        new TableExtension({
          texts: { tableAlign: "", tableAlignAriaLabel: "Zarovnání" },
        }),
      );
      const group = popover(fx).querySelector(
        ".prosemirror-remark-table-editor-align",
      );

      expect(group?.getAttribute("aria-label")).toBe("Zarovnání");
      expect(group?.hasAttribute("aria-labelledby")).toBe(false);
      expect(
        group?.querySelector(".prosemirror-remark-table-editor-align-label"),
      ).toBeNull();
    });
  });

  describe("showing and hiding", () => {
    test("shows with the caret in a cell", () => {
      const fx = render(14);

      expect(popover(fx).hidden).toBe(false);
      expect(fx.view.hasFocus()).toBe(true);
    });

    test("hides outside a table", () => {
      const fx = render(14);
      fx.editor.setSelection(1);

      expect(popover(fx).hidden).toBe(true);
    });

    test("hides when the editor loses the focus", () => {
      const fx = render(14);
      fx.view.dom.blur();

      expect(popover(fx).hidden).toBe(true);
    });

    test("doesn't show in a read-only editor", () => {
      const fx = render(14, markdown, { editable: () => false });

      expect(popover(fx).hidden).toBe(true);
    });

    test("shows for a table selected as a node", () => {
      const fx = render(1);
      fx.editor.setSelection(NodeSelection.create(fx.view.state.doc, 3));

      expect(popover(fx).hidden).toBe(false);
      expect(disabled(fx)).toStrictEqual([
        "prosemirror-remark-table-editor-row-add-above",
        "prosemirror-remark-table-editor-row-delete",
      ]);
    });

    test("shows alongside the link popover", () => {
      const fx = render(
        12,
        "x\n\n| a |\n| - |\n| [cc](https://c.test) |\n\ny\n",
      );

      expect(popover(fx).hidden).toBe(false);
      expect(
        fx.view.dom.parentElement?.querySelector<HTMLElement>(
          ".prosemirror-remark-link-editor",
        )?.hidden,
      ).toBe(false);
    });

    test("isn't there with `editor: false`", () => {
      const fx = render(
        14,
        markdown,
        {},
        new TableExtension({ editor: false }),
      );

      expect(
        fx.view.dom.parentElement?.querySelector(
          ".prosemirror-remark-table-editor",
        ),
      ).toBeNull();
      expect(fx.editor.command(openTableEditor())).toBe(false);
    });
  });

  describe("placement", () => {
    function place(
      tableTop: number,
      tableBottom = 200,
      scrollingEditor = false,
      {
        cells = false,
        focused = false,
        line = { bottom: 0, top: 0 },
        tableLeft = 0,
      } = {},
    ): { hidden: boolean; y: string } {
      const fx = render(14);
      const container = scrollingEditor
        ? fx.view.dom
        : fx.view.dom.parentElement;
      if (container === null) {
        throw new Error("The editor isn't in the page");
      }
      const containerTop = scrollingEditor ? 100 : 0;
      container.style.overflow = "auto";
      container.getBoundingClientRect = (): DOMRect =>
        ({ bottom: 600, left: 0, right: 800, top: containerTop }) as DOMRect;
      Object.defineProperty(container, "clientHeight", {
        value: 600 - containerTop,
      });
      Object.defineProperty(container, "clientWidth", { value: 800 });
      const table = fx.view.nodeDOM(3) as HTMLElement;
      table.getBoundingClientRect = (): DOMRect =>
        ({
          bottom: tableBottom,
          height: tableBottom - tableTop,
          left: tableLeft,
          right: tableLeft + 1000,
          top: tableTop,
        }) as DOMRect;
      popover(fx).getBoundingClientRect = (): DOMRect =>
        ({ bottom: 30, height: 30, top: 0 }) as DOMRect;
      const { coordsAtPos } = fx.view;
      fx.view.coordsAtPos = (pos, side): ReturnType<typeof coordsAtPos> =>
        pos === 3
          ? coordsAtPos.call(fx.view, pos, side)
          : { ...line, left: 0, right: 0 };
      (fx.view.nodeDOM(16) as HTMLElement).getBoundingClientRect =
        (): DOMRect => ({ ...line, left: 0, right: 0 }) as DOMRect;
      if (focused) {
        button(fx, "row-add-below").focus();
      }
      fx.editor.setSelection(
        cells ? CellSelection.create(fx.view.state.doc, 13, 16) : 17,
      );
      return {
        hidden: popover(fx).hidden === true,
        y: popover(fx).style.getPropertyValue(
          "--prosemirror-remark-table-editor-y",
        ),
      };
    }

    test("places the popover above the table", () => {
      expect(place(100)).toStrictEqual({ hidden: false, y: "70px" });
    });

    test("places the popover below the table without room above it", () => {
      expect(place(10)).toStrictEqual({ hidden: false, y: "200px" });
    });

    test("pins the popover to the top when the table's bottom is out of sight", () => {
      expect(place(10, 800)).toStrictEqual({ hidden: false, y: "0px" });
    });

    test("keeps the popover while the table's top is scrolled out of sight", () => {
      expect(place(-500, 800)).toStrictEqual({ hidden: false, y: "0px" });
    });

    test("places the popover below the table when its top is scrolled out of the editor", () => {
      expect(place(50, 300, true)).toStrictEqual({ hidden: false, y: "300px" });
    });

    test("pins the popover to the editor's top when both edges are scrolled out of it", () => {
      expect(place(50, 800, true)).toStrictEqual({ hidden: false, y: "100px" });
    });

    test("keeps a focused popover in the editor when the whole table is scrolled above it", () => {
      expect(place(-300, 50, true, { focused: true })).toStrictEqual({
        hidden: false,
        y: "100px",
      });
    });

    test("keeps the popover for a wide table scrolled sideways", () => {
      expect(place(100, 200, false, { tableLeft: -500 })).toStrictEqual({
        hidden: false,
        y: "70px",
      });
    });

    test.each([
      ["ltr", "100px"],
      ["rtl", "500px"],
    ])("places the popover at the start edge of a %s table", (direction, x) => {
      const fx = render(14);
      fx.view.dom.getBoundingClientRect = (): DOMRect =>
        ({ bottom: 600, left: 0, right: 800, top: 0 }) as DOMRect;
      const table = fx.view.nodeDOM(3) as HTMLElement;
      table.style.direction = direction;
      table.getBoundingClientRect = (): DOMRect =>
        ({ bottom: 200, left: 100, right: 600, top: 100 }) as DOMRect;
      popover(fx).getBoundingClientRect = (): DOMRect =>
        ({
          bottom: 30,
          height: 30,
          left: 0,
          right: 100,
          top: 0,
          width: 100,
        }) as DOMRect;
      fx.editor.setSelection(17);

      expect(
        popover(fx).style.getPropertyValue(
          "--prosemirror-remark-table-editor-x",
        ),
      ).toBe(x);
    });

    test.each([
      ["the line being edited", false],
      ["the head cell of selected cells", true],
    ])("keeps %s clear of a pinned popover", (_, cells) => {
      expect(
        place(10, 800, false, { cells, line: { bottom: 25, top: 5 } }),
      ).toStrictEqual({ hidden: false, y: "25px" });
    });

    test("pins the popover over a line further down", () => {
      expect(
        place(10, 800, false, { line: { bottom: 320, top: 300 } }),
      ).toStrictEqual({ hidden: false, y: "0px" });
    });

    test("hides the popover when the whole table is scrolled out of sight", () => {
      expect(place(-500, -100).hidden).toBe(true);
    });
  });

  describe("disabled buttons", () => {
    test("disables adding above and deleting the header row", () => {
      const fx = render(6);

      expect(disabled(fx)).toStrictEqual([
        "prosemirror-remark-table-editor-row-add-above",
        "prosemirror-remark-table-editor-row-delete",
      ]);
    });

    test("enables every button in a body row", () => {
      const fx = render(14);

      expect(disabled(fx)).toStrictEqual([]);
    });

    test("disables deleting the only column", () => {
      const fx = render(5, "x\n\n| a |\n| - |\n| b |\n\ny\n");
      fx.editor.setSelection(10);

      expect(disabled(fx)).toStrictEqual([
        "prosemirror-remark-table-editor-column-delete",
      ]);
    });

    test("disables deleting every column of selected cells", () => {
      const fx = render(14);
      fx.editor.setSelection(CellSelection.create(fx.view.state.doc, 13, 16));

      expect(disabled(fx)).toStrictEqual([
        "prosemirror-remark-table-editor-column-delete",
      ]);
    });

    test("moves the focus to the next enabled control", async () => {
      expect.assertions(3);

      const fx = render(14);
      button(fx, "row-delete").focus();
      button(fx, "row-delete").click();

      expect(fx.markdown()).toBe("x\n\n| a  | b |\n| :- | - |\n\ny");

      await Promise.resolve();

      expect(document.activeElement).toBe(button(fx, "column-add-left"));
      expect(popover(fx).hidden).toBe(false);
    });

    test("moves the focus when the selection disables the focused button", async () => {
      expect.assertions(3);

      const fx = render(14);
      button(fx, "row-delete").focus();
      fx.editor.setSelection(6);

      expect(button(fx, "row-delete").disabled).toBe(false);

      await Promise.resolve();

      expect(button(fx, "row-delete").disabled).toBe(true);
      expect(document.activeElement).toBe(button(fx, "column-add-left"));
    });
  });

  describe("alignment", () => {
    test("presses the column's alignment", () => {
      const fx = render(6);

      expect(pressed(fx)).toStrictEqual(["Left"]);

      fx.editor.setSelection(9);

      expect(pressed(fx)).toStrictEqual(["None"]);
    });

    test("presses nothing over columns with different alignments", () => {
      const fx = render(14);
      fx.editor.setSelection(CellSelection.create(fx.view.state.doc, 13, 16));

      expect(pressed(fx)).toStrictEqual([]);
    });

    test("presses the alignment of all selected columns", () => {
      const fx = render(14);
      fx.editor.setSelection(CellSelection.create(fx.view.state.doc, 13, 16));
      alignButton(fx, "Center").click();

      expect(pressed(fx)).toStrictEqual(["Center"]);
      expect(fx.markdown()).toBe(
        "x\n\n|  a  |  b  |\n| :-: | :-: |\n|  c  |  d  |\n\ny",
      );
    });

    test.each([
      ["None", "| a |\n| - |"],
      ["Left", "| a  |\n| :- |"],
      ["Center", "|  a  |\n| :-: |"],
      ["Right", "|  a |\n| -: |"],
    ])("sets the alignment with %s", (text, table) => {
      const fx = render(5, "x\n\n| a |\n| - |\n\ny\n");
      fx.editor.setSelection(6);
      alignButton(fx, text).click();

      expect(fx.markdown()).toBe(`x\n\n${table}\n\ny`);
      expect(pressed(fx)).toStrictEqual([text]);
    });
  });

  describe("buttons", () => {
    test.each([
      ["row-add-above", "| a  | b |\n| :- | - |\n|    |   |\n| c  | d |"],
      ["row-add-below", "| a  | b |\n| :- | - |\n| c  | d |\n|    |   |"],
      ["row-delete", "| a  | b |\n| :- | - |"],
      ["column-add-left", "|   | a  | b |\n| - | :- | - |\n|   | c  | d |"],
      ["column-add-right", "| a  |   | b |\n| :- | - | - |\n| c  |   | d |"],
      ["column-delete", "| b |\n| - |\n| d |"],
    ])("%s", (name, table) => {
      const fx = render(14);
      button(fx, name).click();

      expect(fx.markdown()).toBe(`x\n\n${table}\n\ny`);
      expect(fx.view.hasFocus()).toBe(true);
    });

    test.each([
      ["column-add-left", "| a  |   | b |\n| :- | - | - |\n| c  |   | d |"],
      ["column-add-right", "|   | a  | b |\n| - | :- | - |\n|   | c  | d |"],
    ])("%s in a right-to-left table", (name, table) => {
      const fx = render(14);
      (fx.view.nodeDOM(3) as HTMLElement).style.direction = "rtl";
      button(fx, name).click();

      expect(fx.markdown()).toBe(`x\n\n${table}\n\ny`);
    });

    test("each click is one undo step", () => {
      const fx = render(14);
      button(fx, "row-add-below").click();
      button(fx, "column-add-right").click();
      pressKey(fx.view.dom, "z", { ctrlKey: true });

      expect(fx.markdown()).toBe(
        "x\n\n| a  | b |\n| :- | - |\n| c  | d |\n|    |   |\n\ny",
      );
    });

    test("undoes from a button", () => {
      const fx = render(14);
      button(fx, "row-add-below").focus();
      button(fx, "row-add-below").click();
      pressKey(button(fx, "row-add-below"), "z", { ctrlKey: true });

      expect(fx.markdown()).toBe(markdown.trimEnd());
    });

    test("deletes the table and returns the focus to the editor", () => {
      const fx = render(14);
      button(fx, "delete").focus();
      button(fx, "delete").click();

      expect(fx.markdown()).toBe("x\n\ny");
      expect(fx.view.hasFocus()).toBe(true);
      expect(popover(fx).hidden).toBe(true);
    });

    test("returns the focus to the editor with `Escape`", () => {
      const fx = render(14);
      button(fx, "row-add-below").focus();
      pressKey(button(fx, "row-add-below"), "Escape");

      expect(fx.view.hasFocus()).toBe(true);
      expect(fx.view.state.selection.from).toBe(14);
      expect(popover(fx).hidden).toBe(false);
    });

    test("keeps the focus on the button", () => {
      const fx = render(14);
      button(fx, "row-add-below").focus();
      button(fx, "row-add-below").click();

      expect(document.activeElement).toBe(button(fx, "row-add-below"));
      expect(popover(fx).hidden).toBe(false);
    });

    test("doesn't take the focus on mousedown", () => {
      const fx = render(14);

      expect(
        button(fx, "row-add-below").dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
        ),
      ).toBe(false);
    });
  });

  describe("openTableEditor", () => {
    test("focuses the first enabled button", () => {
      const fx = render(6);

      expect(fx.editor.command(openTableEditor())).toBe(true);
      expect(document.activeElement).toBe(button(fx, "row-add-below"));
      expect(popover(fx).hidden).toBe(false);
    });

    test("focuses a button the popover hasn't enabled yet", () => {
      const fx = render(6);
      button(fx, "column-delete").focus();
      fx.editor.setSelection(CellSelection.create(fx.view.state.doc, 13, 16));

      expect(button(fx, "row-add-above").disabled).toBe(true);
      expect(fx.editor.command(openTableEditor())).toBe(true);
      expect(document.activeElement).toBe(button(fx, "row-add-above"));
    });

    test("focuses the first button in a body row", () => {
      const fx = render(14);

      expect(fx.editor.command(openTableEditor())).toBe(true);
      expect(document.activeElement).toBe(button(fx, "row-add-above"));
    });

    test("doesn't apply outside a table", () => {
      const fx = render(1);

      expect(fx.editor.command(openTableEditor())).toBe(false);
      expect(fx.view.hasFocus()).toBe(true);
    });

    test("doesn't apply in a read-only editor", () => {
      const fx = render(14, markdown, { editable: () => false });

      expect(openTableEditor()(fx.view.state, fx.view.dispatch, fx.view)).toBe(
        false,
      );
    });

    test("checks only whether it could apply without a view", () => {
      const fx = render(14);

      expect(openTableEditor()(fx.view.state)).toBe(true);
      expect(document.activeElement).not.toBe(button(fx, "row-add-above"));

      fx.editor.setSelection(1);

      expect(openTableEditor()(fx.view.state)).toBe(false);
    });
  });
});
