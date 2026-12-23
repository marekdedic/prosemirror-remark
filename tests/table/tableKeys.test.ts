import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { GapCursor, gapCursor } from "prosemirror-gapcursor";
import {
  NodeSelection,
  Plugin,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { ProseMirrorUnified } from "prosemirror-unified";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type ProseMirrorEditor, renderProseMirror } from "vitest-prosemirror";

import { GFMExtension } from "../../src/GFMExtension";
import { handleTableKey } from "../../src/table/tableKeys";
import { type BuiltNode, createBuilders } from "../utils/fixture";
import { pressKey } from "../utils/node-view";

const pmu = new ProseMirrorUnified([
  new GFMExtension({ image: { editor: false } }),
]);
const b = createBuilders(pmu.schema());

const buildDoc = (...blocks: Array<BuiltNode>): ProseMirrorNode =>
  b.doc(...blocks) as unknown as ProseMirrorNode;

const table = b.table(
  b.thr(b.th("a1"), b.th("a2")),
  b.tr(b.td("b1"), b.td("b2")),
);
const doc = buildDoc(b.p("before"), table, b.p("after"));
const imageDoc = buildDoc(
  b.p("x"),
  b.table(b.thr(b.th("a", b.img({ src: "a.png" })))),
  b.p(),
);

interface Mounted {
  editor: ProseMirrorEditor;
  view: EditorView;
}

function cellSelection(
  source: ProseMirrorNode,
  ...texts: Array<string>
): Selection {
  const cells = texts.map((text) => posOf(source, text) - 1);
  return CellSelection.create(source, cells[0], cells[cells.length - 1]);
}

function mount(
  source: ProseMirrorNode,
  selection: Selection | number,
  {
    pluginsAfter = [],
    ...props
  }: {
    editable?(): boolean;
    plugins?: Array<Plugin>;
    pluginsAfter?: Array<Plugin>;
  } = {},
): Mounted {
  let view: EditorView | undefined;
  const editor = renderProseMirror(source, {
    editorProps: {
      ...props,
      plugins: [
        ...(props.plugins ?? []),
        ...pmu.plugins(),
        ...pluginsAfter,
        new Plugin({
          view: (editorView): Record<string, never> => {
            view = editorView;
            return {};
          },
        }),
      ],
    },
  });
  editor.setSelection(
    typeof selection === "number"
      ? TextSelection.create(source, selection)
      : selection,
  );
  if (view === undefined) {
    throw new Error("The editor wasn't mounted");
  }
  return { editor, view };
}

function posOf(source: ProseMirrorNode, text: string): number {
  let found = -1;
  source.descendants((node, pos) => {
    if (node.isText && node.text === text) {
      found = pos;
    }
  });
  return found;
}

function press(
  { view }: Mounted,
  key: string,
  modifiers?: KeyboardEventInit,
): boolean {
  return !pressKey(view.dom, key, modifiers);
}

function textBeforeCaret({ editor }: Mounted): string {
  const { $head } = editor.state.selection;
  return $head.parent.textContent.slice(0, $head.parentOffset);
}

const modifiers = [
  ["Alt", { altKey: true }],
  ["Ctrl", { ctrlKey: true }],
  ["Meta", { metaKey: true }],
  ["Shift", { shiftKey: true }],
] as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Enter in a cell", () => {
  test("moves to the end of the cell below", () => {
    const mounted = mount(doc, posOf(doc, "a2"));

    expect(press(mounted, "Enter")).toBe(true);
    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    expect(textBeforeCaret(mounted)).toBe("b2");
  });

  test("adds a row in the last row", () => {
    const mounted = mount(doc, posOf(doc, "b1") + 1);
    press(mounted, "Enter");
    mounted.editor.type("c1");

    expect(pmu.serialize(mounted.editor.doc)).toBe(
      "before\n\n| a1 | a2 |\n| -- | -- |\n| b1 | b2 |\n| c1 |    |\n\nafter\n",
    );
  });

  test("adds a body row in a table with only a header", () => {
    const source = buildDoc(b.p("x"), b.table(b.thr(b.th("a1"))), b.p());
    const mounted = mount(source, posOf(source, "a1"));
    press(mounted, "Enter");

    expect(mounted.editor.doc).toEqualProseMirrorNode(
      buildDoc(b.p("x"), b.table(b.thr(b.th("a1")), b.tr(b.td())), b.p()),
    );
  });

  test("applies to the head of selected cells", () => {
    const mounted = mount(doc, cellSelection(doc, "b1", "a2"));
    press(mounted, "Enter");

    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    expect(textBeforeCaret(mounted)).toBe("b2");
  });

  test("moves down from a selected image without the image editor", () => {
    const source = buildDoc(
      b.p("x"),
      b.table(b.thr(b.th(b.img({ src: "a.png" }))), b.tr(b.td("b1"))),
      b.p(),
    );
    const mounted = mount(source, NodeSelection.create(source, 6));
    press(mounted, "Enter");

    expect(mounted.editor.doc).toEqualProseMirrorNode(source);
    expect(textBeforeCaret(mounted)).toBe("b1");
  });

  test.each(modifiers)("does nothing with %s", (_, modifier) => {
    const pos = posOf(doc, "a1") + 1;
    const mounted = mount(doc, pos);

    expect(press(mounted, "Enter", modifier)).toBe(true);
    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    expect(mounted.editor.state.selection.head).toBe(pos);
  });

  test("an app's own keymap gets the key first", () => {
    const submit = vi.fn(() => true);
    const mounted = mount(doc, posOf(doc, "a1"), {
      plugins: [new Plugin({ props: { handleKeyDown: submit } })],
    });
    press(mounted, "Enter", { ctrlKey: true });

    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe("`Backspace` at the start of the first cell", () => {
  test("selects the table, and a second one deletes it", () => {
    const mounted = mount(doc, posOf(doc, "a1"));

    expect(press(mounted, "Backspace")).toBe(true);
    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    expect(mounted.editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(mounted.editor.state.selection.from).toBe(8);

    press(mounted, "Backspace");

    expect(mounted.editor.doc).toEqualProseMirrorNode(
      buildDoc(b.p("before"), b.p("after")),
    );
  });

  test.each(modifiers)("does nothing with %s", (_, modifier) => {
    const pos = posOf(doc, "a1");
    const mounted = mount(doc, pos);

    expect(press(mounted, "Backspace", modifier)).toBe(true);
    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    expect(mounted.editor.state.selection).toBeInstanceOf(TextSelection);
    expect(mounted.editor.state.selection.head).toBe(pos);
  });

  test("does nothing with `Ctrl-h` on a Mac", () => {
    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
    const mounted = mount(doc, posOf(doc, "a1"));

    expect(press(mounted, "h", { ctrlKey: true })).toBe(true);
    expect(mounted.editor.state.selection).toBeInstanceOf(TextSelection);
  });
});

describe("`Tab` in a cell", () => {
  test.each([
    ["a1", 1, {}, "a2"],
    ["a2", 0, {}, "b1"],
    ["b2", 0, { shiftKey: true }, "b1"],
    ["b1", 2, { shiftKey: true }, "a2"],
  ])(
    "from %s:%i with %j selects the content of %s",
    (from, offset, init, to) => {
      const mounted = mount(doc, posOf(doc, from) + offset);

      expect(press(mounted, "Tab", init)).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
      expect(mounted.editor.state.selection.from).toBe(posOf(doc, to));
      expect(mounted.editor.state.selection.to).toBe(posOf(doc, to) + 2);
    },
  );

  test("adds a row in the last cell and moves to its first cell", () => {
    const mounted = mount(doc, posOf(doc, "b2"));
    press(mounted, "Tab");
    mounted.editor.type("c1");

    expect(pmu.serialize(mounted.editor.doc)).toBe(
      "before\n\n| a1 | a2 |\n| -- | -- |\n| b1 | b2 |\n| c1 |    |\n\nafter\n",
    );
  });

  test("moves from the head of selected cells", () => {
    const mounted = mount(doc, cellSelection(doc, "b2", "a1"));
    press(mounted, "Tab");

    expect(mounted.editor.state.selection.from).toBe(posOf(doc, "a2"));
  });

  test("`Shift-Tab` in the first cell is left to the browser", () => {
    const mounted = mount(doc, posOf(doc, "a1") + 1);

    expect(press(mounted, "Tab", { shiftKey: true })).toBe(false);
    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "a1") + 1);
  });

  test.each(modifiers.filter(([name]) => name !== "Shift"))(
    "with %s is left to the browser",
    (_, modifier) => {
      expect(press(mount(doc, posOf(doc, "a1")), "Tab", modifier)).toBe(false);
    },
  );
});

describe("arrow keys at a cell's edge", () => {
  test.each([
    ["ArrowRight", "a1", 2, "a2", 0],
    ["ArrowRight", "a2", 2, "b1", 0],
    ["ArrowLeft", "b1", 0, "a2", 2],
    ["ArrowLeft", "a2", 0, "a1", 2],
  ])(
    "`%s` from %s:%i moves to %s:%i",
    (key, from, fromOffset, to, toOffset) => {
      const mounted = mount(doc, posOf(doc, from) + fromOffset);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, key)).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
      expect(mounted.editor.state.selection.empty).toBe(true);
      expect(mounted.editor.state.selection.head).toBe(
        posOf(doc, to) + toOffset,
      );
    },
  );

  test.each([
    ["ArrowUp", "b1", 0],
    ["ArrowDown", "a2", 2],
    ["ArrowLeft", "a1", 0],
    ["ArrowRight", "b2", 2],
  ])("`%s` from %s:%i is left to others", (key, text, offset) => {
    const mounted = mount(doc, posOf(doc, text) + offset);
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

    expect(press(mounted, key)).toBe(false);
  });

  test("`ArrowRight` out of a table reaches a gap cursor listed after the table's plugins", () => {
    const source = buildDoc(
      b.p(),
      b.table(b.thr(b.th("a"))),
      b.table(b.thr(b.th("b"))),
      b.p(),
    );
    const mounted = mount(source, posOf(source, "a") + 1, {
      pluginsAfter: [gapCursor()],
    });
    mounted.view.endOfTextblock = (): boolean => true;
    press(mounted, "ArrowRight");

    expect(mounted.editor.state.selection).toBeInstanceOf(GapCursor);
  });

  test("`ArrowLeft` goes by the text's direction", () => {
    const mounted = mount(doc, posOf(doc, "a1") + 2);
    mounted.view.dom.style.direction = "rtl";
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);
    press(mounted, "ArrowLeft");

    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "a2"));
  });

  test.each([
    ["ArrowLeft", 0],
    ["ArrowUp", 0],
    ["ArrowRight", 2],
    ["ArrowDown", 2],
  ])(
    "`%s` with selected cells puts the caret at %i in the head cell",
    (key, offset) => {
      const mounted = mount(doc, cellSelection(doc, "a2", "b1"));

      expect(press(mounted, key)).toBe(true);
      expect(mounted.editor.state.selection.empty).toBe(true);
      expect(mounted.editor.state.selection.head).toBe(
        posOf(doc, "b1") + offset,
      );
    },
  );

  test("inside a cell, `ArrowRight` is left to the browser", () => {
    const mounted = mount(doc, posOf(doc, "a1") + 1);
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(false);

    expect(press(mounted, "ArrowRight")).toBe(false);
  });

  test.each([["ArrowRight"], ["ArrowDown"]])(
    "`%s` with selected text is left to the browser",
    (key) => {
      const pos = posOf(doc, "a1");
      const mounted = mount(doc, TextSelection.create(doc, pos, pos + 2));
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, key)).toBe(false);
    },
  );

  test.each([
    ["Alt", { altKey: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Meta", { metaKey: true }],
  ])("`ArrowRight` with %s is left to the browser", (_, modifier) => {
    const mounted = mount(doc, posOf(doc, "a1") + 2);
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

    expect(press(mounted, "ArrowRight", modifier)).toBe(false);
  });
});

describe("`Shift`-arrow keys at a cell's edge", () => {
  function selectedCells({ editor }: Mounted): [number, number] {
    const { selection } = editor.state;
    if (!(selection instanceof CellSelection)) {
      throw new Error("The selection isn't a cell selection");
    }
    return [selection.$anchorCell.pos, selection.$headCell.pos];
  }

  const cellOf = (text: string): number => posOf(doc, text) - 1;

  test.each([
    ["ArrowRight", "a1", 2, "a2"],
    ["ArrowDown", "a1", 0, "b1"],
    ["ArrowLeft", "b2", 0, "b1"],
    ["ArrowUp", "b2", 1, "a2"],
  ])(
    "`Shift-%s` from %s:%i selects the cells to %s",
    (key, from, offset, to) => {
      const mounted = mount(doc, posOf(doc, from) + offset);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, key, { shiftKey: true })).toBe(true);
      expect(selectedCells(mounted)).toStrictEqual([cellOf(from), cellOf(to)]);
    },
  );

  test.each([
    ["ArrowDown", "b2"],
    ["ArrowLeft", "a1"],
  ])("`Shift-%s` extends or shrinks selected cells to %s", (key, to) => {
    const mounted = mount(doc, cellSelection(doc, "a1", "a2"));

    expect(press(mounted, key, { shiftKey: true })).toBe(true);
    expect(selectedCells(mounted)).toStrictEqual([cellOf("a1"), cellOf(to)]);
  });

  test.each([
    ["ArrowUp", "a1"],
    ["ArrowLeft", "b1"],
    ["ArrowRight", "a2"],
    ["ArrowDown", "b2"],
  ])("`Shift-%s` at the table's edge from %s does nothing", (key, text) => {
    const pos = posOf(doc, text);
    const mounted = mount(doc, pos);
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

    expect(press(mounted, key, { shiftKey: true })).toBe(true);
    expect(mounted.editor.state.selection.head).toBe(pos);
    expect(mounted.editor.state.selection.empty).toBe(true);

    const selected = mount(doc, cellSelection(doc, text, text));

    expect(press(selected, key, { shiftKey: true })).toBe(true);
    expect(selectedCells(selected)).toStrictEqual([cellOf(text), cellOf(text)]);
  });

  test("`Shift-ArrowLeft` goes by the text's direction", () => {
    const mounted = mount(doc, posOf(doc, "a1") + 2);
    mounted.view.dom.style.direction = "rtl";
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);
    press(mounted, "ArrowLeft", { shiftKey: true });

    expect(selectedCells(mounted)).toStrictEqual([cellOf("a1"), cellOf("a2")]);
  });

  test("from selected text, looks at the line the head is on", () => {
    const pos = posOf(doc, "a1");
    const mounted = mount(doc, TextSelection.create(doc, pos, pos + 2));
    const endOfTextblock = vi
      .spyOn(mounted.view, "endOfTextblock")
      .mockReturnValue(true);
    press(mounted, "ArrowDown", { shiftKey: true });

    expect(endOfTextblock.mock.calls[0][1]?.selection.head).toBe(pos + 2);
    expect(endOfTextblock.mock.calls[0][1]?.selection.empty).toBe(true);
    expect(selectedCells(mounted)).toStrictEqual([cellOf("a1"), cellOf("b1")]);
  });

  test("inside a cell, `Shift-ArrowRight` is left to the browser", () => {
    const mounted = mount(doc, posOf(doc, "a1") + 1);
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(false);

    expect(press(mounted, "ArrowRight", { shiftKey: true })).toBe(false);
  });
});

describe("with a gap cursor", () => {
  test.each([
    ["ArrowRight", "a1", 2],
    ["ArrowLeft", "a2", 0],
    ["ArrowRight", "b1", 2],
    ["ArrowLeft", "b2", 0],
  ])(
    "`%s` at the edge of %s doesn't put one between cells",
    (key, text, offset) => {
      const mounted = mount(doc, posOf(doc, text) + offset, {
        plugins: [gapCursor()],
      });
      mounted.view.endOfTextblock = (): boolean => true;
      press(mounted, key);

      expect(mounted.editor.state.selection).not.toBeInstanceOf(GapCursor);
    },
  );

  test("an arrow key puts one between two tables", () => {
    const source = buildDoc(
      b.p(),
      b.table(b.thr(b.th("a"))),
      b.table(b.thr(b.th("b"))),
      b.p(),
    );
    const mounted = mount(source, posOf(source, "a") + 1, {
      plugins: [gapCursor()],
    });
    mounted.view.endOfTextblock = (): boolean => true;
    press(mounted, "ArrowRight");

    expect(mounted.editor.state.selection).toBeInstanceOf(GapCursor);
  });
});

describe("deleting in a cell", () => {
  test.each(
    [
      ["a2", "no modifier", {}] as const,
      ...modifiers.map((modifier) => ["a2", ...modifier] as const),
      ["b2", "no modifier", {}] as const,
    ].flatMap(([text, name, modifier]) => [
      ["Backspace", name, "start", text, modifier, 0] as const,
      ["Delete", name, "end", text, modifier, 2] as const,
    ]),
  )(
    "`%s` with %s at the %s of %s does nothing",
    (key, _name, _edge, text, modifier, offset) => {
      const pos = posOf(doc, text) + offset;
      const mounted = mount(doc, pos);

      expect(press(mounted, key, modifier)).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
      expect(mounted.editor.state.selection.head).toBe(pos);
    },
  );

  test.each([
    ["h", { ctrlKey: true }, 0],
    ["d", { ctrlKey: true }, 2],
  ])(
    "`%s` with %j at a cell's edge does nothing on a Mac",
    (key, init, offset) => {
      const pos = posOf(doc, "a1") + offset;

      expect(press(mount(doc, pos), key, init)).toBe(false);

      vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
      const mounted = mount(doc, pos);

      expect(press(mounted, key, init)).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
    },
  );

  test.each([
    ["Backspace", { altKey: true }, 0, false],
    ["Backspace", { altKey: true }, 2, true],
    ["k", {}, 0, false],
    ["k", {}, 2, true],
  ])(
    "`Ctrl` with `%s` and %j at %i in a cell deletes forwards on a Mac",
    (key, init, offset, handled) => {
      vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
      const mounted = mount(doc, posOf(doc, "a1") + offset);
      const event = new KeyboardEvent("keydown", {
        ctrlKey: true,
        key,
        ...init,
      });

      expect(handleTableKey(mounted.view, event)).toBe(handled);
    },
  );

  test("`Option-D` at a cell's end is left to type its character on a Mac", () => {
    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
    const mounted = mount(doc, posOf(doc, "a1") + 2);

    expect(
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- The base keymap goes by it
      press(mounted, "∂", { altKey: true, code: "KeyD", keyCode: 68 }),
    ).toBe(false);
  });

  test.each([
    ["cells", cellSelection(doc, "a1", "b1")],
    ["an image", NodeSelection.create(imageDoc, 7)],
  ])("`Shift-Delete` with %s selected is left to cut them", (_, selection) => {
    const source = selection.$from.doc;
    const mounted = mount(source, selection);

    expect(press(mounted, "Delete", { shiftKey: true })).toBe(false);
    expect(mounted.editor.doc).toEqualProseMirrorNode(source);

    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });

    expect(press(mounted, "Delete", { shiftKey: true })).toBe(true);
    expect(mounted.editor.doc).not.toEqualProseMirrorNode(source);
  });

  test("`Shift-Delete` with empty cells selected does nothing", () => {
    const source = buildDoc(b.p(), b.table(b.thr(b.th(), b.th())), b.p());
    const mounted = mount(source, CellSelection.create(source, 4, 6));

    expect(press(mounted, "Delete", { shiftKey: true })).toBe(true);
    expect(mounted.editor.doc).toEqualProseMirrorNode(source);
  });

  test.each([["Backspace"], ["Delete"]])(
    "inside a cell, `%s` isn't handled",
    (key) => {
      expect(press(mount(doc, posOf(doc, "a1") + 1), key)).toBe(false);
    },
  );

  test.each([["Backspace"], ["Delete"]])(
    "`%s` deletes selected text",
    (key) => {
      const pos = posOf(doc, "a1");
      const mounted = mount(doc, TextSelection.create(doc, pos, pos + 2));
      press(mounted, key);

      expect(mounted.editor.doc.child(1).child(0)).toEqualProseMirrorNode(
        b.thr(b.th(), b.th("a2")) as unknown as ProseMirrorNode,
      );
    },
  );

  test.each([["Backspace"], ["Delete"]])(
    "`%s` deletes a selected image",
    (key) => {
      const mounted = mount(imageDoc, NodeSelection.create(imageDoc, 7));
      press(mounted, key);

      expect(mounted.editor.doc).toEqualProseMirrorNode(
        buildDoc(b.p("x"), b.table(b.thr(b.th("a"))), b.p()),
      );
    },
  );

  test.each([["Backspace"], ["Delete"]])(
    "`%s` empties selected cells",
    (key) => {
      const mounted = mount(doc, cellSelection(doc, "a1", "b1"));
      press(mounted, key, { altKey: true });

      expect(mounted.editor.doc.child(1)).toEqualProseMirrorNode(
        b.table(
          b.thr(b.th(), b.th("a2")),
          b.tr(b.td(), b.td("b2")),
        ) as unknown as ProseMirrorNode,
      );
    },
  );
});

describe("when keys aren't handled", () => {
  test("in a read-only editor", () => {
    const mounted = mount(doc, posOf(doc, "a1"), { editable: () => false });

    expect(press(mounted, "Enter")).toBe(false);
  });

  test.each([
    ["isComposing", { isComposing: true }],
    ["the key code", { keyCode: 229 }],
  ])("during a composition, by %s", (_, init) => {
    const mounted = mount(doc, posOf(doc, "a1"));
    press(mounted, "Enter", init);

    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "a1"));
  });

  test("with the table selected", () => {
    const mounted = mount(doc, NodeSelection.create(doc, 8));
    press(mounted, "Backspace");

    expect(mounted.editor.doc).toEqualProseMirrorNode(
      buildDoc(b.p("before"), b.p("after")),
    );
  });
});

test.each([
  ["Enter", 13],
  ["Backspace", 8],
])("handles the `%s` ProseMirror creates on mobile", (key, keyCode) => {
  const mounted = mount(doc, posOf(doc, "a2"));
  const event = Object.assign(
    new Event("keydown", { bubbles: true, cancelable: true }),
    { code: key, key, keyCode },
  ) as unknown as KeyboardEvent;

  expect(
    mounted.view.someProp("handleKeyDown", (handler) =>
      handler(mounted.view, event),
    ),
  ).toBe(true);
  expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
  expect(textBeforeCaret(mounted)).toBe(key === "Enter" ? "b2" : "");
});

test.each(
  [
    ["Enter", {}],
    ["Backspace", {}],
    ["Delete", {}],
    ["Enter", { ctrlKey: true }],
    ["Enter", { shiftKey: true }],
  ].flatMap(([key, init]) =>
    [0, 1, 2].map(
      (offset) => [key as string, init as KeyboardEventInit, offset] as const,
    ),
  ),
)("no keymap acts on `%s` with %j in a cell at %i", (key, init, offset) => {
  const { view } = mount(doc, posOf(doc, "b2") + offset);
  const keymapPlugin = pmu.keymapPlugin();

  expect(
    keymapPlugin.props.handleKeyDown?.call(
      keymapPlugin,
      view,
      new KeyboardEvent("keydown", { key, ...init }),
    ),
  ).toBe(false);
});

describe("around a table", () => {
  test("`Backspace` after a table selects it", () => {
    const mounted = mount(doc, posOf(doc, "after"));
    press(mounted, "Backspace");

    expect(mounted.editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
  });

  const cell = b.table(b.thr(b.th("a")));

  describe("`Delete` before a block with only a one-cell table", () => {
    test.each<[string, BuiltNode, BuiltNode]>([
      ["a quote after a paragraph", b.p("x"), b.blockquote(cell)],
      ["a list after a paragraph", b.p("x"), b.ul(b.li(cell))],
      [
        "nested quotes after a heading",
        b.heading({ level: 1 }, "x"),
        b.blockquote(b.blockquote(cell)),
      ],
      ["a quote after a code block", b.code_block("x"), b.blockquote(cell)],
    ])("selects %s", (_, before, block) => {
      const source = buildDoc(before, block, b.p());
      const mounted = mount(source, 2);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, "Delete")).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(source);
      expect(mounted.editor.state.selection).toBeInstanceOf(NodeSelection);
      expect(mounted.editor.state.selection.from).toBe(3);
    });

    test("selects a quote in the same list item", () => {
      const source = buildDoc(b.ul(b.li(b.p("x"), b.blockquote(cell))), b.p());
      const mounted = mount(source, 4);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, "Delete")).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(source);
      expect(mounted.editor.state.selection.from).toBe(5);
    });

    test("moves into the cell from an empty paragraph, deleting it", () => {
      const source = buildDoc(b.p("x"), b.p(), b.blockquote(cell), b.p());
      const mounted = mount(source, 4);

      expect(press(mounted, "Delete")).toBe(true);
      expect(mounted.editor.doc).toEqualProseMirrorNode(
        buildDoc(b.p("x"), b.blockquote(cell), b.p()),
      );
      expect(mounted.editor.state.selection.$head.parent.textContent).toBe("a");
    });

    test.each([
      ["d", { ctrlKey: true }],
      ["∂", { altKey: true, keyCode: 68 }],
    ])("selects it with `%s` and %o on a Mac", (key, modifier) => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
      const mounted = mount(buildDoc(b.p("x"), b.blockquote(cell), b.p()), 2);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);

      expect(press(mounted, key, modifier)).toBe(true);
      expect(mounted.editor.state.selection).toBeInstanceOf(NodeSelection);
    });

    test.each<[string, number, ProseMirrorNode, KeyboardEventInit]>([
      [
        "in the middle of a text",
        2,
        buildDoc(b.p("xy"), b.blockquote(cell), b.p()),
        {},
      ],
      [
        "before a larger table",
        2,
        buildDoc(b.p("x"), b.blockquote(table), b.p()),
        {},
      ],
      [
        "before a quote with text",
        2,
        buildDoc(b.p("x"), b.blockquote(b.p("y"))),
        {},
      ],
      ["at the document's end", 2, buildDoc(b.p("x")), {}],
      [
        "with `Shift`",
        2,
        buildDoc(b.p("x"), b.blockquote(cell), b.p()),
        { shiftKey: true },
      ],
    ])("is left alone %s", (_, pos, source, modifier) => {
      const mounted = mount(source, pos);
      vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(
        source.child(0).textContent === "x",
      );

      expect(
        handleTableKey(
          mounted.view,
          new KeyboardEvent("keydown", { key: "Delete", ...modifier }),
        ),
      ).toBe(false);
    });
  });

  const tables = buildDoc(b.p("before"), table, table, b.p("after"));

  test.each(
    (
      [
        ["ArrowLeft", "after", 0, "before", 6],
        ["ArrowUp", "after", 0, "before", 6],
        ["ArrowRight", "before", 6, "after", 0],
        ["ArrowDown", "before", 6, "after", 0],
      ] as const
    ).flatMap((row) => [[...row, 0] as const, [...row, 3] as const]),
  )(
    "`Shift-%s` from %s:%i moves the head past the tables to %s:%i, from the anchor at %i",
    (key, from, fromOffset, to, toOffset, anchorOffset) => {
      const anchor = posOf(tables, from) + anchorOffset;
      const mounted = mount(
        tables,
        TextSelection.create(tables, anchor, posOf(tables, from) + fromOffset),
      );

      expect(press(mounted, key, { shiftKey: true })).toBe(true);
      expect(mounted.editor.state.selection.anchor).toBe(anchor);
      expect(mounted.editor.state.selection.head).toBe(
        posOf(tables, to) + toOffset,
      );
    },
  );

  test("a selection over a table shrinks back over it", () => {
    const mounted = mount(
      doc,
      TextSelection.create(doc, posOf(doc, "before"), posOf(doc, "after")),
    );
    press(mounted, "ArrowLeft", { shiftKey: true });

    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "before") + 6);
  });

  test.each([
    ["ArrowLeft", { ctrlKey: true }, ""],
    ["ArrowUp", { ctrlKey: true }, ""],
    ["ArrowLeft", { altKey: true }, "MacIntel"],
    ["ArrowUp", { altKey: true }, "MacIntel"],
    ["PageUp", {}, ""],
  ])("`Shift-%s` with %j shrinks it back too", (key, init, platform) => {
    vi.stubGlobal("navigator", { platform, userAgent: "" });
    const mounted = mount(
      doc,
      TextSelection.create(doc, posOf(doc, "before"), posOf(doc, "after")),
    );

    expect(press(mounted, key, { ...init, shiftKey: true })).toBe(true);
    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "before") + 6);
  });

  test("`Shift-PageDown` shrinks a backward selection over a table", () => {
    const mounted = mount(
      doc,
      TextSelection.create(
        doc,
        posOf(doc, "after") + 5,
        posOf(doc, "before") + 6,
      ),
    );

    expect(press(mounted, "PageDown", { shiftKey: true })).toBe(true);
    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "after"));
  });

  test.each([
    ["ArrowLeft", { ctrlKey: true }, 2],
    ["ArrowUp", { ctrlKey: true }, 2],
    ["PageUp", {}, 2],
    ["PageUp", {}, 0],
  ])(
    "`Shift-%s` with %j at %i after a table is left to the browser",
    (key, init, offset) => {
      const pos = posOf(doc, "after") + offset;
      const anchor = offset === 0 ? pos + 1 : posOf(doc, "before");
      const mounted = mount(doc, TextSelection.create(doc, anchor, pos));

      expect(press(mounted, key, { ...init, shiftKey: true })).toBe(false);
      expect(mounted.editor.state.selection.head).toBe(pos);
    },
  );

  test.each([
    ["ArrowUp", "before", "after"],
    ["ArrowDown", "after", "before"],
  ])("`Shift-%s` looks at the line the head is on", (key, anchor, head) => {
    const mounted = mount(
      doc,
      TextSelection.create(doc, posOf(doc, anchor), posOf(doc, head)),
    );
    const endOfTextblock = vi
      .spyOn(mounted.view, "endOfTextblock")
      .mockReturnValue(false);

    expect(press(mounted, key, { shiftKey: true })).toBe(false);

    const { selection } = endOfTextblock.mock.calls[0][1] ?? {};

    expect(selection?.empty).toBe(true);
    expect(selection?.head).toBe(posOf(doc, head));
  });

  test("`Shift-ArrowLeft` goes by the text's direction", () => {
    const mounted = mount(doc, posOf(doc, "before") + 6);
    mounted.view.dom.style.direction = "rtl";
    vi.spyOn(mounted.view, "endOfTextblock").mockReturnValue(true);
    press(mounted, "ArrowLeft", { shiftKey: true });

    expect(mounted.editor.state.selection.head).toBe(posOf(doc, "after"));
  });

  test.each([
    ["without Shift", { ctrlKey: false }, "after"],
    ["with Alt", { altKey: true, shiftKey: true }, "after"],
  ])("arrow keys %s are left alone", (_, init, text) => {
    const mounted = mount(doc, posOf(doc, text));
    press(mounted, "ArrowUp", init);

    expect(mounted.editor.state.selection.head).toBe(posOf(doc, text));
  });

  test("`Shift-ArrowLeft` away from a table is left alone", () => {
    const source = buildDoc(b.p("a"), b.p("b"), table, b.p());
    const mounted = mount(source, posOf(source, "b"));

    expect(press(mounted, "ArrowLeft", { shiftKey: true })).toBe(false);
  });
});

describe("in a list item", () => {
  const list = buildDoc(
    b.ul(b.li(b.p("one")), b.li(b.p("two"), table, b.p("three"))),
  );

  const tablePos = posOf(list, "a1") - 3;

  test.each([
    ["Tab", "a cell", {}, posOf(list, "a1"), true],
    ["Tab", "the table", {}, NodeSelection.create(list, tablePos), false],
    [
      "Shift-Tab",
      "the first cell",
      { shiftKey: true },
      posOf(list, "a1"),
      false,
    ],
    [
      "Shift-Tab",
      "the table",
      { shiftKey: true },
      NodeSelection.create(list, tablePos),
      false,
    ],
  ])(
    "`%s` in %s doesn't move the item",
    (_key, _target, init, selection, handled) => {
      const mounted = mount(list, selection);

      expect(press(mounted, "Tab", init)).toBe(handled);
      expect(mounted.editor.doc).toEqualProseMirrorNode(list);
    },
  );

  test("`Tab` in the item's text still sinks it", () => {
    const mounted = mount(list, posOf(list, "two"));

    expect(press(mounted, "Tab")).toBe(true);
  });
});

test.each([
  ["# "],
  ["> "],
  ["- "],
  ["1. "],
  ["```js "],
  ["    "],
  ["---{Enter}"],
])("the block input rule for %j doesn't apply in a cell", (input) => {
  const source = buildDoc(
    b.p("x"),
    b.table(b.thr(b.th("a1")), b.tr(b.td())),
    b.p(),
  );
  const mounted = mount(source, posOf(source, "a1") + 6);
  mounted.editor.type(input);

  expect(mounted.editor.doc.child(1).child(1).textContent).toBe(
    input.replace("{Enter}", ""),
  );
  expect(mounted.editor.doc.childCount).toBe(3);
});

test("a hard break or a horizontal rule can't be inserted in a cell", () => {
  const mounted = mount(doc, posOf(doc, "a1"));
  mounted.editor.type("{Shift-Enter}{Mod-_}");

  expect(mounted.editor.doc).toEqualProseMirrorNode(doc);
});
