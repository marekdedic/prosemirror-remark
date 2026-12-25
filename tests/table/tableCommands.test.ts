import type { Node as ProseMirrorNode } from "prosemirror-model";

import {
  AllSelection,
  type Command,
  EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { ProseMirrorUnified } from "prosemirror-unified";
import { describe, expect, test } from "vitest";

import { GFMExtension } from "../../src/GFMExtension";
import {
  addTableColumnAfter,
  addTableColumnBefore,
  addTableRowAfter,
  addTableRowBefore,
  deleteTable,
  deleteTableColumn,
  deleteTableRow,
  insertTable,
  setTableColumnAlign,
} from "../../src/table/TableExtension";
import { type BuiltNode, createBuilders } from "../utils/fixture";
import { posOf } from "../utils/position";

const pmu = new ProseMirrorUnified([new GFMExtension()]);
const b = createBuilders(pmu.schema());

const doc = b.doc(
  b.p("x"),
  b.table(
    b.thr(b.th("a1"), b.th("a2")),
    b.tr(b.td("b1"), b.td("b2")),
    b.tr(b.td("c1"), b.td("c2")),
  ),
  b.p("y"),
);
const other = b.table(b.thr(b.th("h")), b.tr(b.td("d")));
const headerOnly = b.doc(
  b.p("x"),
  b.table(b.thr(b.th("a1"), b.th("a2"))),
  b.p("y"),
);

function applies(
  source: ProseMirrorNode,
  selection: Selection,
  command: Command,
): boolean {
  const state = EditorState.create({ doc: source, selection });
  const withoutDispatch = command(state);
  const withDispatch = command(state, () => undefined);

  expect(withDispatch).toBe(withoutDispatch);

  return withDispatch;
}

function caret(source: ProseMirrorNode, text: string): Selection {
  return TextSelection.create(source, posOf(source, text) + 1);
}

function cells(source: ProseMirrorNode, from: string, to: string): Selection {
  return CellSelection.create(
    source,
    posOf(source, from) - 1,
    posOf(source, to) - 1,
  );
}

function run(
  source: ProseMirrorNode,
  selection: Selection,
  command: Command,
): EditorState {
  const state = EditorState.create({
    doc: source,
    plugins: pmu.plugins(),
    selection,
  });

  expect(command(state)).toBe(true);

  let result: EditorState | undefined;
  command(state, (tr) => {
    result = state.applyTransaction(tr).state;
  });
  if (result === undefined) {
    throw new Error("The command didn't dispatch");
  }
  return result;
}

function tableNode(source: ProseMirrorNode): Selection {
  return NodeSelection.create(source, 3);
}

describe("insertTable", () => {
  test("replaces an empty paragraph with a table and puts the caret in it", () => {
    const source = b.doc(b.p("x"), b.p(), b.p("y"));
    const state = run(
      source,
      TextSelection.create(source, 4),
      insertTable({ columns: 2, rows: 1 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(
        b.p("x"),
        b.table(b.thr(b.th(), b.th()), b.tr(b.td(), b.td())),
        b.p("y"),
      ),
    );
    expect(state).toHaveSelection(6);
  });

  test("has three columns and two body rows by default", () => {
    const source = b.doc(b.p("x"), b.p(), b.p("y"));
    const state = run(source, TextSelection.create(source, 4), insertTable());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n|   |   |   |\n| - | - | - |\n|   |   |   |\n|   |   |   |\n\ny\n",
    );
  });

  test("inserts a table with only a header", () => {
    const source = b.doc(b.p("x"), b.p(), b.p("y"));
    const state = run(
      source,
      TextSelection.create(source, 4),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("x"), b.table(b.thr(b.th())), b.p("y")),
    );
  });

  test("splits a paragraph", () => {
    const source = b.doc(b.p("abcd"));
    const state = run(
      source,
      TextSelection.create(source, 3),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("ab"), b.table(b.thr(b.th())), b.p("cd")),
    );
  });

  test("inserts a table after a paragraph at its end", () => {
    const source = b.doc(b.p("ab"), b.p("y"));
    const state = run(
      source,
      TextSelection.create(source, 3),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("ab"), b.table(b.thr(b.th())), b.p("y")),
    );
  });

  test("adds paragraphs around a table at the document's edges", () => {
    const source = b.doc(b.p());
    const state = run(
      source,
      TextSelection.create(source, 1),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p(), b.table(b.thr(b.th())), b.p()),
    );
    expect(state).toHaveSelection(5);
  });

  test("replaces the whole document", () => {
    const state = run(doc, new AllSelection(doc), insertTable({ columns: 1 }));

    expect(pmu.serialize(state.doc)).toBe("|   |\n| - |\n|   |\n|   |\n");
  });

  test.each<
    [
      string,
      Array<BuiltNode>,
      Array<BuiltNode>,
      Array<BuiltNode>,
      Array<BuiltNode>,
    ]
  >([
    ["before a table", [], [other], [b.p()], [other, b.p()]],
    ["after a table", [other], [], [b.p(), other], [b.p()]],
    ["before a paragraph", [], [b.p("x")], [b.p()], [b.p("x")]],
    ["before an empty paragraph", [], [b.p()], [b.p()], [b.p()]],
    ["that is the whole document", [], [], [b.p()], [b.p()]],
    [
      "before a list",
      [],
      [b.ol(b.li(b.p("x")))],
      [b.p()],
      [b.ol(b.li(b.p("x")))],
    ],
  ])("replaces a whole list %s", (_, before, after, left, right) => {
    const source = b.doc(
      ...before,
      b.ul(b.li(b.p("first")), b.li(b.p("last"))),
      ...after,
    );
    const state = run(
      source,
      TextSelection.create(
        source,
        posOf(source, "first"),
        posOf(source, "last") + 4,
      ),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(...left, b.table(b.thr(b.th())), ...right),
    );
    expect(state).toHaveSelection(b.doc(...left).content.size + 3);
  });

  test("replaces the first items of a list", () => {
    const source = b.doc(
      b.ul(b.li(b.p("a")), b.li(b.p("b")), b.li(b.p("c"))),
      b.p("x"),
    );
    const state = run(
      source,
      TextSelection.create(source, posOf(source, "a"), posOf(source, "c")),
      insertTable({ columns: 1, rows: 0 }),
    );

    expect(pmu.serialize(state.doc)).toBe("* |   |\n  | - |\n\n  c\n\nx\n");
  });

  test.each([
    ["no columns", { columns: 0 }],
    ["negative columns", { columns: -1 }],
    ["fractional columns", { columns: 1.5 }],
    ["negative rows", { rows: -1 }],
    ["fractional rows", { rows: 0.5 }],
    ["infinite rows", { rows: Infinity }],
  ])("doesn't apply with %s", (_, options) => {
    const source = b.doc(b.p());

    expect(
      applies(source, TextSelection.create(source, 1), insertTable(options)),
    ).toBe(false);
  });

  test.each([
    ["in a cell", caret(doc, "b1")],
    ["with cells selected", cells(doc, "b1", "c2")],
    ["with a table selected", tableNode(doc)],
  ])("doesn't apply %s", (_, selection) => {
    expect(applies(doc, selection, insertTable())).toBe(false);
  });

  test("doesn't apply in a code block", () => {
    const source = b.doc(b.code_block("abc"));

    expect(
      applies(source, TextSelection.create(source, 2), insertTable()),
    ).toBe(false);
  });
});

describe("addTableRowBefore", () => {
  test("adds a row above the caret's row", () => {
    const state = run(doc, caret(doc, "c2"), addTableRowBefore());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n| b1 | b2 |\n|    |    |\n| c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(caret(state.doc, "c2"));
  });

  test("adds a row above selected cells", () => {
    const state = run(doc, cells(doc, "c2", "b1"), addTableRowBefore());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n|    |    |\n| b1 | b2 |\n| c1 | c2 |\n\ny\n",
    );
  });

  test.each([
    ["in the header row", caret(doc, "a2")],
    ["with the header row selected", cells(doc, "a1", "b2")],
    ["with the table selected", tableNode(doc)],
    ["outside a table", caret(doc, "x")],
  ])("doesn't apply %s", (_, selection) => {
    expect(applies(doc, selection, addTableRowBefore())).toBe(false);
  });
});

describe("addTableRowAfter", () => {
  test("adds a row below the caret's row", () => {
    const state = run(doc, caret(doc, "b1"), addTableRowAfter());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n| b1 | b2 |\n|    |    |\n| c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(caret(state.doc, "b1"));
  });

  test("adds a body row below the header row", () => {
    const state = run(doc, caret(doc, "a1"), addTableRowAfter());

    expect(state.doc.child(1).child(1)).toEqualProseMirrorNode(
      b.tr(b.td(), b.td()),
    );
  });

  test("adds a body row to a table with only a header", () => {
    const state = run(headerOnly, caret(headerOnly, "a2"), addTableRowAfter());

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(
        b.p("x"),
        b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td(), b.td())),
        b.p("y"),
      ),
    );
  });

  test("adds a row below selected cells", () => {
    const state = run(doc, cells(doc, "a1", "b1"), addTableRowAfter());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n| b1 | b2 |\n|    |    |\n| c1 | c2 |\n\ny\n",
    );
    expect(state.selection).toBeInstanceOf(CellSelection);
  });

  test("adds a row below the header of a selected table", () => {
    const state = run(doc, tableNode(doc), addTableRowAfter());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n|    |    |\n| b1 | b2 |\n| c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(tableNode(state.doc));
  });

  test("doesn't apply outside a table", () => {
    expect(applies(doc, caret(doc, "y"), addTableRowAfter())).toBe(false);
  });
});

describe("addTableColumnBefore", () => {
  test("adds a column left of the caret's column", () => {
    const state = run(doc, caret(doc, "b2"), addTableColumnBefore());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 |   | a2 |\n| -- | - | -- |\n| b1 |   | b2 |\n| c1 |   | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(caret(state.doc, "b2"));
  });

  test("adds a header cell without alignment", () => {
    const source = b.doc(
      b.p("x"),
      b.table(b.thr(b.th({ align: "center" }, "a1")), b.tr(b.td("b1"))),
      b.p("y"),
    );
    const state = run(source, caret(source, "a1"), addTableColumnBefore());

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(
        b.p("x"),
        b.table(
          b.thr(b.th(), b.th({ align: "center" }, "a1")),
          b.tr(b.td(), b.td("b1")),
        ),
        b.p("y"),
      ),
    );
  });

  test("adds a header cell to a table with only a header", () => {
    const state = run(
      headerOnly,
      caret(headerOnly, "a1"),
      addTableColumnBefore(),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("x"), b.table(b.thr(b.th(), b.th("a1"), b.th("a2"))), b.p("y")),
    );
  });

  test("adds a column left of selected cells", () => {
    const state = run(doc, cells(doc, "b2", "c2"), addTableColumnBefore());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 |   | a2 |\n| -- | - | -- |\n| b1 |   | b2 |\n| c1 |   | c2 |\n\ny\n",
    );
    expect(state.selection).toBeInstanceOf(CellSelection);
  });

  test("adds a first column to a selected table", () => {
    const state = run(doc, tableNode(doc), addTableColumnBefore());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n|   | a1 | a2 |\n| - | -- | -- |\n|   | b1 | b2 |\n|   | c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(tableNode(state.doc));
  });

  test("doesn't apply outside a table", () => {
    expect(applies(doc, caret(doc, "x"), addTableColumnBefore())).toBe(false);
  });
});

describe("addTableColumnAfter", () => {
  test("adds a column right of the caret's column", () => {
    const state = run(doc, caret(doc, "a1"), addTableColumnAfter());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 |   | a2 |\n| -- | - | -- |\n| b1 |   | b2 |\n| c1 |   | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(caret(state.doc, "a1"));
  });

  test("adds a last header cell to a table with only a header", () => {
    const state = run(
      headerOnly,
      caret(headerOnly, "a2"),
      addTableColumnAfter(),
    );

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("x"), b.table(b.thr(b.th("a1"), b.th("a2"), b.th())), b.p("y")),
    );
  });

  test("adds a column right of selected cells", () => {
    const state = run(doc, cells(doc, "a1", "c1"), addTableColumnAfter());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 |   | a2 |\n| -- | - | -- |\n| b1 |   | b2 |\n| c1 |   | c2 |\n\ny\n",
    );
  });

  test("doesn't apply outside a table", () => {
    expect(applies(doc, caret(doc, "x"), addTableColumnAfter())).toBe(false);
  });
});

describe("deleteTableRow", () => {
  test("deletes the caret's row and moves to the row below", () => {
    const state = run(doc, caret(doc, "b2"), deleteTableRow());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -- |\n| c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(posOf(state.doc, "c2") + 2);
  });

  test("moves to the row above from the last row", () => {
    const state = run(doc, caret(doc, "c1"), deleteTableRow());

    expect(state).toHaveSelection(posOf(state.doc, "b1") + 2);
  });

  test("deletes selected rows, leaving only the header", () => {
    const state = run(doc, cells(doc, "c2", "b1"), deleteTableRow());

    expect(state.doc).toEqualProseMirrorNode(headerOnly);
    expect(state).toHaveSelection(posOf(state.doc, "a1") + 2);
  });

  test.each([
    ["in the header row", caret(doc, "a1")],
    ["with the header row selected", cells(doc, "a2", "b2")],
    ["with the table selected", tableNode(doc)],
    ["in a table with only a header", caret(headerOnly, "a1")],
    ["outside a table", caret(doc, "x")],
  ])("doesn't apply %s", (_, selection) => {
    expect(applies(selection.$head.doc, selection, deleteTableRow())).toBe(
      false,
    );
  });
});

describe("deleteTableColumn", () => {
  test("deletes the caret's column", () => {
    const state = run(doc, caret(doc, "b1"), deleteTableColumn());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a2 |\n| -- |\n| b2 |\n| c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(posOf(state.doc, "b2") + 2);
  });

  test("moves to the column on the left from the last column", () => {
    const state = run(doc, caret(doc, "c2"), deleteTableColumn());

    expect(state).toHaveSelection(posOf(state.doc, "c1") + 2);
  });

  test("deletes selected columns", () => {
    const source = b.doc(
      b.p("x"),
      b.table(
        b.thr(b.th("a1"), b.th("a2"), b.th("a3")),
        b.tr(b.td("b1"), b.td("b2"), b.td("b3")),
      ),
      b.p("y"),
    );
    const state = run(source, cells(source, "b2", "a1"), deleteTableColumn());

    expect(pmu.serialize(state.doc)).toBe("x\n\n| a3 |\n| -- |\n| b3 |\n\ny\n");
    expect(state).toHaveSelection(posOf(state.doc, "a3") + 2);
  });

  test("deletes the first column of a selected table", () => {
    const state = run(doc, tableNode(doc), deleteTableColumn());

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a2 |\n| -- |\n| b2 |\n| c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(tableNode(state.doc));
  });

  test("deletes a column of a table with only a header", () => {
    const state = run(headerOnly, caret(headerOnly, "a1"), deleteTableColumn());

    expect(state.doc).toEqualProseMirrorNode(
      b.doc(b.p("x"), b.table(b.thr(b.th("a2"))), b.p("y")),
    );
  });

  test.each([
    ["with every column selected", cells(doc, "a1", "c2")],
    [
      "in a table with one column",
      caret(b.doc(b.p("x"), b.table(b.thr(b.th("a1"))), b.p("y")), "a1"),
    ],
    ["outside a table", caret(doc, "x")],
  ])("doesn't apply %s", (_, selection) => {
    expect(applies(selection.$head.doc, selection, deleteTableColumn())).toBe(
      false,
    );
  });
});

describe("deleteTable", () => {
  test.each([
    ["the caret's table", caret(doc, "b1")],
    ["a table with selected cells", cells(doc, "a1", "b2")],
    ["a selected table", tableNode(doc)],
  ])("deletes %s", (_, selection) => {
    const state = run(doc, selection, deleteTable());

    expect(state.doc).toEqualProseMirrorNode(b.doc(b.p("x"), b.p("y")));
  });

  test("doesn't apply outside a table", () => {
    expect(applies(doc, caret(doc, "x"), deleteTable())).toBe(false);
  });
});

describe("setTableColumnAlign", () => {
  test("sets the alignment of the caret's column", () => {
    const state = run(doc, caret(doc, "c2"), setTableColumnAlign("right"));

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| -- | -: |\n| b1 | b2 |\n| c1 | c2 |\n\ny\n",
    );
    expect(state).toHaveSelection(caret(state.doc, "c2"));
  });

  test("sets the alignment of selected columns", () => {
    const state = run(
      doc,
      cells(doc, "b1", "c2"),
      setTableColumnAlign("center"),
    );

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n|  a1 |  a2 |\n| :-: | :-: |\n|  b1 |  b2 |\n|  c1 |  c2 |\n\ny\n",
    );
    expect(state.selection).toBeInstanceOf(CellSelection);
  });

  test("sets the alignment of a selected table's first column", () => {
    const state = run(doc, tableNode(doc), setTableColumnAlign("left"));

    expect(pmu.serialize(state.doc)).toBe(
      "x\n\n| a1 | a2 |\n| :- | -- |\n| b1 | b2 |\n| c1 | c2 |\n\ny\n",
    );
  });

  test("removes the alignment", () => {
    const source = b.doc(
      b.p("x"),
      b.table(b.thr(b.th({ align: "left" }, "a1")), b.tr(b.td("b1"))),
      b.p("y"),
    );
    const state = run(source, caret(source, "b1"), setTableColumnAlign(null));

    expect(pmu.serialize(state.doc)).toBe("x\n\n| a1 |\n| -- |\n| b1 |\n\ny\n");
  });

  test("applies without dispatching when nothing would change", () => {
    const state = EditorState.create({
      doc,
      plugins: pmu.plugins(),
      selection: caret(doc, "b1"),
    });
    let dispatched = false;

    expect(
      setTableColumnAlign(null)(state, () => {
        dispatched = true;
      }),
    ).toBe(true);
    expect(dispatched).toBe(false);
  });

  test("doesn't apply outside a table", () => {
    expect(applies(doc, caret(doc, "x"), setTableColumnAlign("left"))).toBe(
      false,
    );
  });
});

describe("in a table that isn't rectangular", () => {
  const ragged = b.doc(
    b.p("x"),
    b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b1"))),
    b.p("y"),
  );

  test.each([
    ["addTableRowAfter", addTableRowAfter()],
    ["addTableColumnAfter", addTableColumnAfter()],
    ["deleteTable", deleteTable()],
    ["setTableColumnAlign", setTableColumnAlign("left")],
  ])("%s doesn't apply", (_, command) => {
    expect(applies(ragged, caret(ragged, "b1"), command)).toBe(false);
  });

  test("insertTable doesn't apply with the table selected", () => {
    expect(applies(ragged, tableNode(ragged), insertTable())).toBe(false);
  });
});
