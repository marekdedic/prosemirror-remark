import type { Node as ProseMirrorNode } from "prosemirror-model";

import { history, undo, undoDepth } from "prosemirror-history";
import {
  type Command,
  EditorState,
  type Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { EditorView } from "prosemirror-view";
import { describe, expect, test, vi } from "vitest";

import { BlockquoteExtension } from "../src/syntax-extensions/BlockquoteExtension";
import { HorizontalRuleExtension } from "../src/syntax-extensions/HorizontalRuleExtension";
import { TableExtension } from "../src/syntax-extensions/TableExtension";
import { UnorderedListExtension } from "../src/syntax-extensions/UnorderedListExtension";
import { normalize } from "../src/utils/tableNormalize";
import { inCell } from "../src/utils/tableSelection";
import {
  type BuiltNode,
  createExtensionFixture,
  type TestBuilders,
} from "./utils/fixture";

const fx = createExtensionFixture(new TableExtension(), [
  new BlockquoteExtension(),
  new HorizontalRuleExtension(),
  new UnorderedListExtension(),
]);
const { b, pmu } = fx;

const buildDoc = (...blocks: Array<BuiltNode>): ProseMirrorNode =>
  b.doc(...blocks) as unknown as ProseMirrorNode;

const table = (text: string): BuiltNode =>
  b.table(
    b.thr(b.th(`${text}1`), b.th(`${text}2`)),
    b.tr(b.td(`${text}3`), b.td(`${text}4`)),
  );

function createState(doc: ProseMirrorNode, selection?: Selection): EditorState {
  return EditorState.create({
    doc,
    plugins: [...pmu.plugins(), history()],
    ...(selection !== undefined && { selection }),
  });
}

function fixed(state: EditorState): EditorState {
  return state.apply(state.tr.setSelection(state.selection));
}

function posOf(doc: ProseMirrorNode, text: string): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (node.isText && node.text?.includes(text) === true) {
      found = pos + node.text.indexOf(text);
    }
  });
  return found;
}

function selectedCells({ selection }: EditorState): Array<string | undefined> {
  return selection instanceof CellSelection
    ? [selection.$anchorCell, selection.$headCell].map(
        ($cell) => $cell.nodeAfter?.textContent,
      )
    : [];
}

describe("documents", () => {
  const cases: Array<
    [
      string,
      (builders: TestBuilders) => Array<BuiltNode>,
      (builders: TestBuilders) => Array<BuiltNode>,
    ]
  > = [
    [
      "long and short rows",
      (): Array<BuiltNode> => [
        b.p("a"),
        b.table(
          b.thr(b.th("b"), b.th("c")),
          b.tr(b.td("d")),
          b.tr(b.td("e"), b.td("f"), b.td("g"), b.td("h")),
          b.tr(b.td("i")),
        ),
        b.p("j"),
      ],
      (): Array<BuiltNode> => [
        b.p("a"),
        b.table(
          b.thr(b.th("b"), b.th("c")),
          b.tr(b.td("d"), b.td()),
          b.tr(b.td("e"), b.td("f")),
          b.tr(b.td("i"), b.td()),
        ),
        b.p("j"),
      ],
    ],
    [
      "a short header",
      (): Array<BuiltNode> => [
        b.p("a"),
        b.table(
          b.thr(b.th({ align: "left" }, "b")),
          b.tr(b.td("c"), b.td("d")),
        ),
        b.p("e"),
      ],
      (): Array<BuiltNode> => [
        b.p("a"),
        b.table(b.thr(b.th({ align: "left" }, "b")), b.tr(b.td("c"))),
        b.p("e"),
      ],
    ],
    [
      "only a table",
      (): Array<BuiltNode> => [table("a")],
      (): Array<BuiltNode> => [b.p(), table("a"), b.p()],
    ],
    [
      "a table of empty cells",
      (): Array<BuiltNode> => [b.table(b.thr(b.th()))],
      (): Array<BuiltNode> => [b.p(), b.table(b.thr(b.th())), b.p()],
    ],
    [
      "several empty paragraphs around a table",
      (): Array<BuiltNode> => [b.p(), b.p(), b.p(), table("a"), b.p(), b.p()],
      (): Array<BuiltNode> => [b.p(), table("a"), b.p()],
    ],
    [
      "a list ending in a table",
      (): Array<BuiltNode> => [b.ul(b.li(b.p("a"), table("b")))],
      (): Array<BuiltNode> => [b.ul(b.li(b.p("a"), table("b"))), b.p()],
    ],
    [
      "several empty paragraphs after a list ending in a table",
      (): Array<BuiltNode> => [b.ul(b.li(b.p("a"), table("b"))), b.p(), b.p()],
      (): Array<BuiltNode> => [b.ul(b.li(b.p("a"), table("b"))), b.p()],
    ],
    [
      "a horizontal rule in a blockquote before a table",
      (): Array<BuiltNode> => [b.blockquote(b.hr(), table("a")), b.p("b")],
      (): Array<BuiltNode> => [
        b.p(),
        b.blockquote(b.hr(), table("a")),
        b.p("b"),
      ],
    ],
    [
      "nothing to fix",
      (): Array<BuiltNode> => [b.p("a"), table("b"), b.p("c"), b.p()],
      (): Array<BuiltNode> => [b.p("a"), table("b"), b.p("c"), b.p()],
    ],
    [
      "no table",
      (): Array<BuiltNode> => [b.p(), b.p()],
      (): Array<BuiltNode> => [b.p(), b.p()],
    ],
  ];

  test.each(cases)("%s: the first transaction fixes it", (_, before, after) => {
    const doc = buildDoc(...before(b));
    const state = fixed(createState(doc));

    expect(state.doc).toEqualProseMirrorNode(buildDoc(...after(b)));
    expect(pmu.serialize(state.doc)).toBe(pmu.serialize(doc));
    expect(normalize(state)).toBeNull();
    expect(undoDepth(state)).toBe(0);
  });

  const ragged = buildDoc(
    b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b1"))),
  );

  function mountView(isEditable: () => boolean): EditorView {
    return new EditorView(document.createElement("div"), {
      editable: isEditable,
      state: createState(ragged),
    });
  }

  function select(view: EditorView, text: string): void {
    const { doc, tr } = view.state;
    view.dispatch(tr.setSelection(TextSelection.create(doc, posOf(doc, text))));
  }

  test("a read-only editor doesn't change until it's editable", () => {
    let editable = false;
    const view = mountView(() => editable);
    select(view, "a2");

    expect(view.state.doc).toBe(ragged);

    editable = true;
    view.setProps({});
    select(view, "b1");

    expect(view.state.doc.childCount).toBe(3);
    expect(view.state.doc.child(1).child(1).childCount).toBe(2);

    view.destroy();
  });

  test("an editor is fixed when it's created", async () => {
    expect.assertions(3);

    const view = mountView(() => true);

    expect(view.state.doc).toBe(ragged);

    await Promise.resolve();

    expect(view.state.doc).toEqualProseMirrorNode(
      buildDoc(
        b.p(),
        b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b1"), b.td())),
        b.p(),
      ),
    );
    expect(undoDepth(view.state)).toBe(0);

    view.destroy();
  });

  test("an editor is fixed when it's given a new state", async () => {
    expect.assertions(1);

    const doc = buildDoc(b.p("a"));
    const view = new EditorView(document.createElement("div"), {
      state: createState(doc),
    });
    await Promise.resolve();
    view.updateState(
      EditorState.create({ doc: ragged, plugins: view.state.plugins }),
    );
    await Promise.resolve();

    expect(view.state.doc.childCount).toBe(3);

    view.destroy();
  });

  test("a read-only editor is fixed when it becomes editable", async () => {
    expect.assertions(2);

    const view = mountView(() => false);
    await Promise.resolve();

    expect(view.state.doc).toBe(ragged);

    view.setProps({ editable: (): boolean => true });
    await Promise.resolve();

    expect(view.state.doc.childCount).toBe(3);

    view.destroy();
  });

  test("an editor that doesn't need fixing gets no transaction", async () => {
    expect.assertions(1);

    const dispatchTransaction = vi.fn<(tr: Transaction) => void>();
    const view = new EditorView(document.createElement("div"), {
      dispatchTransaction,
      state: createState(buildDoc(b.p("a"), table("b"), b.p("c"))),
    });
    await Promise.resolve();

    expect(dispatchTransaction).not.toHaveBeenCalled();

    view.destroy();
  });

  test("an edit by a read-only editor's app is still fixed", () => {
    const view = mountView(() => false);
    view.dispatch(view.state.tr.insertText("x", posOf(ragged, "b1")));

    expect(view.state.doc.child(1).child(1).childCount).toBe(2);

    view.destroy();
  });

  test("a selection in a read-only editor still doesn't join cells", () => {
    const view = mountView(() => false);
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.create(ragged, posOf(ragged, "a1"), posOf(ragged, "a2")),
      ),
    );

    expect(view.state.doc).toBe(ragged);
    expect(selectedCells(view.state)).toStrictEqual(["a1", "a2"]);

    view.destroy();
  });

  test("a selection between a read-only document's outer tables is left alone", () => {
    const doc = buildDoc(table("a"), b.p("mid"), table("b"));
    const selection = TextSelection.create(
      doc,
      posOf(doc, "a1"),
      posOf(doc, "b4") + 1,
    );
    const view = new EditorView(document.createElement("div"), {
      editable: (): boolean => false,
      state: createState(doc),
    });
    view.dispatch(view.state.tr.setSelection(selection));

    expect(view.state.doc).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);

    view.destroy();
  });

  test("a table that isn't rectangular has no selected cell", () => {
    const doc = buildDoc(
      b.p(),
      b.table(b.thr(b.th("a"), b.th("b")), b.tr(b.td("c"))),
      b.p(),
    );
    const state = createState(doc, TextSelection.create(doc, posOf(doc, "a")));

    expect(inCell(state)).toBeNull();
    expect(inCell(fixed(state))).toMatchObject({ headColumn: 0, headRow: 0 });
  });

  test("undo restores a deleted paragraph after a table", () => {
    const doc = buildDoc(b.p("a"), table("b"), b.p("c"));
    const state = createState(doc);
    const deleted = state.apply(
      state.tr.delete(doc.content.size - 3, doc.content.size),
    );

    expect(deleted.doc).toEqualProseMirrorNode(
      buildDoc(b.p("a"), table("b"), b.p()),
    );

    let undone = deleted;
    const undoCommand: Command = undo;
    undoCommand(deleted, (tr) => {
      undone = deleted.apply(tr);
    });

    expect(undone.doc).toEqualProseMirrorNode(doc);
  });
});

describe("selections", () => {
  const doc = buildDoc(
    b.p("before"),
    table("a"),
    table("b"),
    b.p("between"),
    b.ul(b.li(b.p("item"), table("c"), b.p("last"))),
    b.p("after"),
  );
  const select = (anchor: string, head: string): EditorState =>
    fixed(
      createState(
        doc,
        TextSelection.create(doc, posOf(doc, anchor), posOf(doc, head) + 1),
      ),
    );
  const start = (text: string): number => posOf(doc, text);
  const end = (text: string): number => posOf(doc, text) + text.length;

  test.each([
    ["before", "a1", start("before"), start("between")],
    ["before", "b4", start("before"), start("between")],
    ["between", "b4", start("between"), end("before")],
    ["between", "a1", start("between"), end("before")],
    ["a1", "between", end("before"), start("between") + 1],
    ["a3", "b1", end("before"), start("between")],
    ["b1", "a3", start("between"), end("before")],
    ["between", "c1", start("between"), start("last")],
    ["after", "c4", start("after"), end("item")],
    ["a1", "c1", end("before"), start("last")],
    ["before", "after", start("before"), start("after") + 1],
  ])("from %s to %s takes in whole tables", (anchor, head, from, to) => {
    const state = select(anchor, head);

    expect([state.selection.anchor, state.selection.head]).toStrictEqual([
      from,
      to,
    ]);
    expect(state.selection).toBeInstanceOf(TextSelection);
    expect(normalize(state)).toBeNull();
  });

  test.each([
    ["a1", "a2"],
    ["a4", "a1"],
    ["c3", "c2"],
  ])("from %s to %s selects cells", (anchor, head) => {
    const state = select(anchor, head);

    expect(state.selection).toBeInstanceOf(CellSelection);
    expect(selectedCells(state)).toStrictEqual([anchor, head]);
  });

  test("text in one cell stays selected", () => {
    const pos = posOf(doc, "a1");
    const { selection } = fixed(
      createState(doc, TextSelection.create(doc, pos, pos + 2)),
    );

    expect([selection.anchor, selection.head]).toStrictEqual([pos, pos + 2]);
  });

  test("moving the head between a cell and past the table gives the same selection", () => {
    let state = createState(doc);
    const heads = ["a1", "between", "b2", "between", "a3"].map((head) => {
      state = state.apply(
        state.tr.setSelection(
          TextSelection.create(doc, posOf(doc, "before"), posOf(doc, head)),
        ),
      );
      return state.selection.head;
    });

    expect(new Set(heads)).toStrictEqual(new Set([start("between")]));
  });

  test("deleting a widened selection deletes the table and joins the paragraphs", () => {
    const state = select("a1", "b4");
    const deleted = state.apply(state.tr.deleteSelection());

    expect(deleted.doc.child(0).textContent).toBe("beforebetween");
    expect(deleted.doc.child(1).type.name).toBe("bullet_list");
  });
});
