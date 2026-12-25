import type { Node as ProseMirrorNode } from "prosemirror-model";

import {
  NodeSelection,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { describe, expect, test } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { GFMExtension } from "../../src/GFMExtension";
import { HTMLExtension } from "../../src/HTMLExtension";
import { TableExtension } from "../../src/table/TableExtension";
import {
  type BuiltNode,
  createExtensionFixture,
  type TestBuilders,
} from "../utils/fixture";
import { drop, type DropInput } from "../utils/input";
import { posOf, posOfNode } from "../utils/position";

type Select = (doc: ProseMirrorNode) => Selection;

const fx = createExtensionFixture(new TableExtension(), [new GFMExtension()]);

const table = (b: TestBuilders, ...rows: Array<Array<string>>): BuiltNode =>
  b.table(
    ...rows.map((row, index) =>
      index === 0
        ? b.thr(...row.map((cell) => b.th(cell)))
        : b.tr(...row.map((cell) => b.td(cell))),
    ),
  );

const rows = [
  ["a1", "a2"],
  ["b1", "b2"],
  ["c1", "c2"],
];

const before = (b: TestBuilders): Array<BuiltNode> => [
  b.p("before"),
  table(b, ...rows),
  b.p("after"),
];

const beforeMarkdown = `before

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`;

function at(search: string, offset = 1): (doc: ProseMirrorNode) => number {
  return (doc) => posOf(doc, search) + offset;
}

function cells(from: string, to = from): Select {
  return (doc) =>
    CellSelection.create(doc, posOf(doc, from) - 1, posOf(doc, to) - 1);
}

function node(name: string): Select {
  return (doc) => NodeSelection.create(doc, posOfNode(doc, name));
}

function text(from: string, to = from): Select {
  return (doc) =>
    TextSelection.create(doc, posOf(doc, from), posOf(doc, to) + to.length);
}

describe("cells dropped on a cell", () => {
  test("move onto the cells from there on", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: at("c1") },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["", ""], ["b1", "b2"]),
        b.p("after"),
      ],
      `before

| a1 | a2 |
| -- | -- |
|    |    |
| b1 | b2 |

after`,
    );
  });

  test("are copied and add the columns they need", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: at("c2"), copy: true },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2", ""], ["b1", "b2", ""], ["c1", "b1", "b2"]),
        b.p("after"),
      ],
      `before

| a1 | a2 |    |
| -- | -- | -- |
| b1 | b2 |    |
| c1 | b1 | b2 |

after`,
    );
  });

  test("add the rows they need when a column moves down", () => {
    expect(fx).toTransformDrop(
      before,
      cells("a1", "c1"),
      { at: at("b2") },
      (b) => [
        b.p("before"),
        table(b, ["", "a2"], ["", "a1"], ["", "b1"], ["", "c1"]),
        b.p("after"),
      ],
      `before

|   | a2 |
| - | -- |
|   | a1 |
|   | b1 |
|   | c1 |

after`,
    );
  });

  test("keep the type of the cells they land on", () => {
    expect(fx).toTransformDrop(
      before,
      cells("a1", "a2"),
      { at: at("c1") },
      (b) => [
        b.p("before"),
        table(b, ["", ""], ["b1", "b2"], ["a1", "a2"]),
        b.p("after"),
      ],
      `before

|    |    |
| -- | -- |
| b1 | b2 |
| a1 | a2 |

after`,
    );
  });

  test("move into another table", () => {
    expect(fx).toTransformDrop(
      (b) => [...before(b), table(b, ["x1", "x2"], ["y1", "y2"]), b.p("end")],
      cells("a1", "c2"),
      { at: at("y1") },
      (b) => [
        b.p("before"),
        table(b, ["", ""], ["", ""], ["", ""]),
        b.p("after"),
        table(b, ["x1", "x2"], ...rows),
        b.p("end"),
      ],
      `before

|   |   |
| - | - |
|   |   |
|   |   |

after

| x1 | x2 |
| -- | -- |
| a1 | a2 |
| b1 | b2 |
| c1 | c2 |

end`,
    );
  });

  test("land in the nearest cell when dropped between rows", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: at("c1", -2) },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["", ""], ["b1", "b2"]),
        b.p("after"),
      ],
      `before

| a1 | a2 |
| -- | -- |
|    |    |
| b1 | b2 |

after`,
    );
  });

  test("stay when moved onto themselves", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "c1"),
      { at: at("c1") },
      before,
      beforeMarkdown,
    );
  });

  test("move in a single undo step", () => {
    expect(fx).toUndoDrop(
      before,
      cells("b1", "b2"),
      { at: at("c2") },
      before,
      beforeMarkdown,
    );
  });
});

describe("cells dropped outside a table", () => {
  test("become a table beside a paragraph", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: at("after", 4) },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["", ""], ["c1", "c2"]),
        b.p("after"),
        table(b, ["b1", "b2"]),
        b.p(),
      ],
      `before

| a1 | a2 |
| -- | -- |
|    |    |
| c1 | c2 |

after

| b1 | b2 |
| -- | -- |`,
    );
  });

  test("become tab-separated text in a code block", () => {
    expect(fx).toTransformDrop(
      (b) => [...before(b), b.code_block("code")],
      cells("b1", "c2"),
      { at: at("code", 2), copy: true },
      (b) => [...before(b), b.code_block("co<anchor>b1\tb2\nc1\tc2<head>de")],
      `${beforeMarkdown}

\`\`\`
cob1\tb2
c1\tc2de
\`\`\``,
    );
  });

  test("insert the text of a single cell", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1"),
      { at: at("after", 2) },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["", "b2"], ["c1", "c2"]),
        b.p("af<anchor>b1<head>ter"),
      ],
      `before

| a1 | a2 |
| -- | -- |
|    | b2 |
| c1 | c2 |

afb1ter`,
    );
  });

  test("do nothing when a single cell is empty", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("before"), b.table(b.thr(b.th("a1"), b.th())), b.p("after")],
      (doc) => CellSelection.create(doc, posOf(doc, "a1") + 3),
      { at: at("after", 2) },
      (b) => [b.p("before"), b.table(b.thr(b.th("a1"), b.th())), b.p("after")],
      `before

| a1 |   |
| -- | - |

after`,
    );
  });
});

describe("content dropped on a cell", () => {
  test("becomes a single line when it's from several paragraphs", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("one"), b.p("two"), ...before(b)],
      text("one", "two"),
      { at: at("b1"), copy: true },
      (b) => [
        b.p("one"),
        b.p("two"),
        b.p("before"),
        table(b, ["a1", "a2"], ["b<anchor>one two<head>1", "b2"], ["c1", "c2"]),
        b.p("after"),
      ],
      `one

two

before

| a1        | a2 |
| --------- | -- |
| bone two1 | b2 |
| c1        | c2 |

after`,
    );
  });

  test("loses its hard breaks", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x", "one", b.br(), "two"), ...before(b)],
      text("one", "two"),
      { at: at("b1") },
      (b) => [
        b.p("x"),
        b.p("before"),
        table(b, ["a1", "a2"], ["b<anchor>one two<head>1", "b2"], ["c1", "c2"]),
        b.p("after"),
      ],
      `x

before

| a1        | a2 |
| --------- | -- |
| bone two1 | b2 |
| c1        | c2 |

after`,
    );
  });

  test("moves as it is when it's text on one line", () => {
    expect(fx).toTransformDrop(
      before,
      text("b1"),
      { at: at("c1") },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["", "b2"], ["c<anchor>b1<head>1", "c2"]),
        b.p("after"),
      ],
      `before

| a1   | a2 |
| ---- | -- |
|      | b2 |
| cb11 | c2 |

after`,
    );
  });

  test("moves as it is when it's an image that isn't selected", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x", b.img({ src: "i.png" })), ...before(b)],
      text("before"),
      { at: at("b1"), dragged: "img" },
      (b) => [
        b.p("x"),
        b.p("before"),
        b.table(
          b.thr(b.th("a1"), b.th("a2")),
          b.tr(b.td("b", b.img({ src: "i.png" }), "1"), b.td("b2")),
          b.tr(b.td("c1"), b.td("c2")),
        ),
        b.p("after"),
      ],
      `x

before

| a1           | a2 |
| ------------ | -- |
| b![](i.png)1 | b2 |
| c1           | c2 |

after`,
    );
  });

  test("goes beside the table when it's a selected block", () => {
    expect(fx).toTransformDrop(
      (b) => [b.heading({ level: 1 }, "Title"), ...before(b)],
      node("heading"),
      { at: at("b1") },
      (b) => [
        b.p("before"),
        b.heading({ level: 1 }, "Title"),
        table(b, ...rows),
        b.p("after"),
      ],
      `before

# Title

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`,
    );
  });

  test("goes beside the table when there's a table in it", () => {
    expect(fx).toTransformDrop(
      (b) => [...before(b), table(b, ["x1"], ["y1"]), b.p("end")],
      text("before", "after"),
      { at: at("y1"), copy: true },
      (b) => [
        ...before(b),
        table(b, ["x1"], ["y1"]),
        b.p("<anchor>before"),
        table(b, ...rows),
        b.p("after<head>"),
        b.p("end"),
      ],
      `${beforeMarkdown}

| x1 |
| -- |
| y1 |

${beforeMarkdown}

end`,
    );
  });

  test("goes beside the table without the blank paragraphs around a table", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p(), table(b, ["x1"]), b.p(), ...before(b)],
      (doc) => TextSelection.create(doc, 1, posOf(doc, "before") - 2),
      { at: at("a1"), copy: true },
      (b) => [
        b.p(),
        table(b, ["x1"]),
        b.p(),
        b.p("before"),
        table(b, ["x1"]),
        table(b, ...rows),
        b.p("after"),
      ],
      `| x1 |
| -- |



before

| x1 |
| -- |

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`,
    );
  });

  test("stays when a selection over a table is moved into itself", () => {
    expect(fx).toTransformDrop(
      before,
      text("before", "after"),
      { at: at("b1") },
      before,
      beforeMarkdown,
    );
  });
});

describe("a table dropped as a node", () => {
  test("stays when moved into itself", () => {
    expect(fx).toTransformDrop(
      before,
      node("table"),
      { at: at("b1") },
      before,
      beforeMarkdown,
    );
  });

  test("is copied beside itself", () => {
    expect(fx).toTransformDrop(
      before,
      node("table"),
      { at: at("a1"), copy: true },
      (b) => [
        b.p("before"),
        table(b, ...rows),
        table(b, ...rows),
        b.p("after"),
      ],
      `before

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`,
    );
  });

  test("moves beside a code block", () => {
    expect(fx).toTransformDrop(
      (b) => [...before(b), b.code_block("code")],
      node("table"),
      { at: at("code", 1) },
      (b) => [
        b.p("before"),
        b.p("after"),
        table(b, ...rows),
        b.code_block("code"),
      ],
      `before

after

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

\`\`\`
code
\`\`\``,
    );
  });
});

describe("content with a table dropped outside a table", () => {
  test("becomes text in a code block", () => {
    expect(fx).toTransformDrop(
      (b) => [...before(b), b.code_block("code")],
      text("before", "after"),
      { at: at("code", 2), copy: true },
      (b) => [
        ...before(b),
        b.code_block("co<anchor>before\na1\ta2\nb1\tb2\nc1\tc2\nafter<head>de"),
      ],
      `${beforeMarkdown}

\`\`\`
cobefore
a1\ta2
b1\tb2
c1\tc2
afterde
\`\`\``,
    );
  });

  test("becomes a paragraph between blocks when it's text from a cell", () => {
    expect(fx).toTransformDrop(
      before,
      text("b1"),
      { at: at("before", -1), copy: true },
      (b) => [b.p("<anchor>b1<head>"), ...before(b)],
      `b1

${beforeMarkdown}`,
    );
  });
});

describe("text from a cell of a table in a quote", () => {
  const quoted = (
    b: TestBuilders,
    ...content: Array<Array<string>>
  ): Array<BuiltNode> => [
    b.blockquote(b.p("in"), table(b, ...content), b.p("out")),
    b.p("end"),
  ];

  test("moves to another cell", () => {
    expect(fx).toTransformDrop(
      (b) => quoted(b, ...rows),
      text("b1"),
      { at: at("c1") },
      (b) => quoted(b, ["a1", "a2"], ["", "b2"], ["c<anchor>b1<head>1", "c2"]),
      `> in
>
> | a1   | a2 |
> | ---- | -- |
> |      | b2 |
> | cb11 | c2 |
>
> out

end`,
    );
  });

  test("moves to a paragraph", () => {
    expect(fx).toTransformDrop(
      (b) => quoted(b, ["a1"], ["b1"]),
      text("b1"),
      { at: at("end") },
      (b) => [
        b.blockquote(b.p("in"), table(b, ["a1"], [""]), b.p("out")),
        b.p("e<anchor>b1<head>nd"),
      ],
      `> in
>
> | a1 |
> | -- |
> |    |
>
> out

eb1nd`,
    );
  });
});

describe("a drop at the edge of a row", () => {
  test.each([
    [
      "before a row",
      at("c1", -2),
      ["b1", "b2"],
      ["<anchor>before<head>c1", "c2"],
    ],
    [
      "at a row's start",
      at("c1", -1),
      ["b1", "b2"],
      ["<anchor>before<head>c1", "c2"],
    ],
    [
      "at a row's end",
      at("b2", 3),
      ["b1", "b2<anchor>before<head>"],
      ["c1", "c2"],
    ],
    [
      "at the table's end",
      at("c2", 4),
      ["b1", "b2"],
      ["c1", "c2<anchor>before<head>"],
    ],
  ])("puts text %s in the nearest cell", (_name, position, second, third) => {
    const after = (b: TestBuilders): Array<BuiltNode> => [
      b.p("before"),
      table(b, ["a1", "a2"], second, third),
      b.p("after"),
    ];

    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: position, copy: true },
      after,
      fx.pmu.serialize(fx.b.doc(...after(fx.b))).trimEnd(),
    );
  });

  test("puts an image in the nearest cell", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x", b.img({ src: "i.png" })), ...before(b)],
      node("image"),
      { at: at("b2", 3) },
      (b) => [
        b.p("x"),
        b.p("before"),
        b.table(
          b.thr(b.th("a1"), b.th("a2")),
          b.tr(b.td("b1"), b.td("b2", b.img({ src: "i.png" }))),
          b.tr(b.td("c1"), b.td("c2")),
        ),
        b.p("after"),
      ],
      `x

before

| a1 | a2           |
| -- | ------------ |
| b1 | b2![](i.png) |
| c1 | c2           |

after`,
    );
  });

  describe.each([
    ["between cells", at("b2", -1)],
    ["at the end of a row", at("b2", 3)],
    ["at the end of the table", at("c2", 4)],
  ])("%s", (_, position) => {
    const imageText: Select = (doc) => {
      const pos = posOfNode(doc, "image");
      return TextSelection.create(doc, pos, pos + 1);
    };

    test.each<[string, Select, Omit<DropInput, "at">, Select]>([
      ["a selected image as a node", node("image"), {}, node("image")],
      [
        "an image that isn't selected as a node",
        text("before"),
        { dragged: "img" },
        node("image"),
      ],
      [
        "an image from outside the editor as a node",
        text("before"),
        { external: { "text/html": '<img src="i.png">' } },
        node("image"),
      ],
      ["an image in selected text as text", imageText, {}, imageText],
    ])("selects %s", (__, selection, input, expected) => {
      const content = before(fx.b);
      const editor = renderProseMirror(
        input.external === undefined
          ? fx.b.doc(fx.b.p("x", fx.b.img({ src: "i.png" })), ...content)
          : fx.b.doc(...content),
        { editorProps: { plugins: fx.pmu.plugins() } },
      );
      editor.setSelection(selection(editor.doc));

      drop(editor, { at: position, ...input });

      expect(editor).toHaveSelection(expected(editor.doc));
    });
  });

  test("puts a selected block beside the table", () => {
    expect(fx).toTransformDrop(
      (b) => [b.heading({ level: 1 }, "Title"), ...before(b)],
      node("heading"),
      { at: at("a2", 3) },
      (b) => [
        b.p("before"),
        b.heading({ level: 1 }, "Title"),
        table(b, ...rows),
        b.p("after"),
      ],
      `before

# Title

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`,
    );
  });

  test("pastes cells from the last cell of the row on", () => {
    expect(fx).toTransformDrop(
      before,
      cells("c1", "c2"),
      { at: at("a2", 3) },
      (b) => [
        b.p("before"),
        table(b, ["a1", "c1", "c2"], ["b1", "b2", ""], ["", "", ""]),
        b.p("after"),
      ],
      `before

| a1 | c1 | c2 |
| -- | -- | -- |
| b1 | b2 |    |
|    |    |    |

after`,
    );
  });

  test("pastes cells from the last cell on at the table's end", () => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: at("c2", 4) },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2", ""], ["", "", ""], ["c1", "b1", "b2"]),
        b.p("after"),
      ],
      `before

| a1 | a2 |    |
| -- | -- | -- |
|    |    |    |
| c1 | b1 | b2 |

after`,
    );
  });
});

describe("content that text would lose a part of", () => {
  const code = "\n\n```\ncode\n```";
  const image = (b: TestBuilders): BuiltNode => b.img({ src: "i.png" });

  const imageTable = (b: TestBuilders): BuiltNode =>
    b.table(b.thr(b.th("a1", image(b)), b.th("a2")));
  const imageMarkdown = `| a1![](i.png) | a2 |
| ------------ | -- |`;

  test("goes beside a code block as a table when cells are moved", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x"), imageTable(b), b.code_block("code")],
      cells("a1", "a2"),
      { at: at("code") },
      (b) => [
        b.p("x"),
        table(b, ["", ""]),
        imageTable(b),
        b.code_block("code"),
      ],
      `x

|   |   |
| - | - |

${imageMarkdown}${code}`,
    );
  });

  test("goes beside a code block as a table when cells are copied", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x"), imageTable(b), b.code_block("code")],
      cells("a1", "a2"),
      { at: at("code"), copy: true },
      (b) => [b.p("x"), imageTable(b), imageTable(b), b.code_block("code")],
      `x

${imageMarkdown}

${imageMarkdown}${code}`,
    );
  });

  test.each<[string, Select]>([
    ["a single cell", cells("a1")],
    [
      "text from a cell",
      (doc): Selection =>
        TextSelection.create(doc, posOf(doc, "a1"), posOf(doc, "a1") + 3),
    ],
  ])("goes beside a code block as a paragraph from %s", (_name, select) => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x"), imageTable(b), b.code_block("code")],
      select,
      { at: at("code") },
      (b) => [
        b.p("x"),
        table(b, ["", "a2"]),
        b.p("<anchor>a1", image(b), "<head>"),
        b.code_block("code"),
      ],
      `x

|   | a2 |
| - | -- |

a1![](i.png)${code}`,
    );
  });

  test("goes beside a code block when it's a rule with a table", () => {
    expect(fx).toTransformDrop(
      (b) => [
        b.p("one"),
        table(b, ["a1"]),
        b.hr(),
        b.p("two"),
        b.code_block("code"),
      ],
      text("one", "two"),
      { at: at("code"), copy: true },
      (b) => [
        b.p("one"),
        table(b, ["a1"]),
        b.hr(),
        b.p("two"),
        b.p("<anchor>one"),
        table(b, ["a1"]),
        b.hr(),
        b.p("two<head>"),
        b.code_block("code"),
      ],
      `one

| a1 |
| -- |

---

two

one

| a1 |
| -- |

---

two${code}`,
    );
  });

  test("goes beside a table when it's a rule dropped on a cell", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("x", "one"), b.hr(), b.p("two"), ...before(b)],
      text("one", "two"),
      { at: at("b1"), copy: true },
      (b) => [
        b.p("xone"),
        b.hr(),
        b.p("two"),
        b.p("before"),
        b.p("<anchor>one"),
        b.hr(),
        b.p("two<head>"),
        table(b, ...rows),
        b.p("after"),
      ],
      `xone

---

two

before

one

---

two

| a1 | a2 |
| -- | -- |
| b1 | b2 |
| c1 | c2 |

after`,
    );
  });

  test("goes in a cell when it's an image", () => {
    expect(fx).toTransformDrop(
      (b) => [b.p("one", image(b)), b.p("two"), table(b, ["a1"]), b.p("end")],
      text("one", "two"),
      { at: at("a1"), copy: true },
      (b) => [
        b.p("one", image(b)),
        b.p("two"),
        b.table(b.thr(b.th("a<anchor>one", image(b), " two<head>1"))),
        b.p("end"),
      ],
      `one![](i.png)

two

| aone![](i.png) two1 |
| ------------------- |

end`,
    );
  });
});

test("text from a cell without an image goes in a code block", () => {
  expect(fx).toTransformDrop(
    (b) => [...before(b), b.code_block("code")],
    text("b1"),
    { at: at("code", 2), copy: true },
    (b) => [...before(b), b.code_block("co<anchor>b1<head>de")],
    `${beforeMarkdown}

\`\`\`
cob1de
\`\`\``,
  );
});

describe("a drop between blocks", () => {
  const grid = (b: TestBuilders): BuiltNode => table(b, ["b1", "b2"]);

  test.each<
    [
      string,
      (doc: ProseMirrorNode) => number,
      (b: TestBuilders) => Array<BuiltNode>,
    ]
  >([
    [
      "at the document's start",
      (): number => 0,
      (b): Array<BuiltNode> => [b.p(), grid(b), ...before(b)],
    ],
    [
      "before a table",
      at("before", 7),
      (b): Array<BuiltNode> => [
        b.p("before"),
        grid(b),
        table(b, ...rows),
        b.p("after"),
      ],
    ],
    [
      "at the document's end",
      (doc): number => doc.content.size,
      (b): Array<BuiltNode> => [...before(b), grid(b), b.p()],
    ],
  ])("makes a table of cells %s", (_name, position, after) => {
    expect(fx).toTransformDrop(
      before,
      cells("b1", "b2"),
      { at: position, copy: true },
      after,
      fx.pmu.serialize(fx.b.doc(...after(fx.b))).trimEnd(),
    );
  });
});

test("a selection with a table is copied to the document's end", () => {
  expect(fx).toTransformDrop(
    before,
    text("before", "after"),
    { at: (doc): number => doc.content.size, copy: true },
    (b) => [
      ...before(b),
      b.p("<anchor>before"),
      table(b, ...rows),
      b.p("after<head>"),
    ],
    `${beforeMarkdown}\n\n${beforeMarkdown}`,
  );
});

describe("cells dropped on a task list item", () => {
  test.each([
    ["first", 1],
    ["second", 3],
  ])("become a table after its text from its %s half", (_name, offset) => {
    expect(fx).toTransformDrop(
      (b) => [
        b.p("x"),
        table(b, ["a1", "a2"]),
        b.ul(b.taskListItem(b.p("task"))),
      ],
      cells("a1", "a2"),
      { at: at("task", offset), copy: true },
      (b) => [
        b.p("x"),
        table(b, ["a1", "a2"]),
        b.ul(b.taskListItem(b.p("task"), table(b, ["a1", "a2"]))),
        b.p(),
      ],
      `x

| a1 | a2 |
| -- | -- |

* [ ] task
  | a1 | a2 |
  | -- | -- |`,
    );
  });
});

test("a hard break beside a table becomes a line ending in a code block", () => {
  expect(fx).toTransformDrop(
    (b) => [
      b.p("one", b.br(), "two"),
      table(b, ["a1"]),
      b.p("after"),
      b.code_block("code"),
    ],
    text("one", "after"),
    { at: at("code", 2) },
    (b) => [b.p(), b.code_block("co<anchor>one\ntwo\na1\nafter<head>de")],
    `\`\`\`
coone
two
a1
afterde
\`\`\``,
  );
});

describe("a selection starting in a container and placed beside the target", () => {
  const taskList = (b: TestBuilders): BuiltNode =>
    b.bullet_list(
      b.task_list_item({ checked: true }, b.p("one")),
      b.task_list_item({ checked: false }, b.p("two")),
    );
  const quote = (b: TestBuilders): BuiltNode =>
    b.blockquote(b.p("one"), b.p("two"));
  const nested = (b: TestBuilders): BuiltNode =>
    b.bullet_list(
      b.regular_list_item(b.bullet_list(b.regular_list_item(b.p("one")))),
      b.regular_list_item(b.p("two")),
    );

  test.each([
    ["a task list", taskList, "* [x] one\n* [ ] two"],
    ["a quote", quote, "> one\n>\n> two"],
    ["a nested list", nested, "* * one\n* two"],
  ])("keeps %s beside a table", (_name, container, markdown) => {
    expect(fx).toTransformDrop(
      (b) => [container(b), b.hr(), b.p("end"), table(b, ["a1"]), b.p("after")],
      text("one", "end"),
      { at: at("a1"), copy: true },
      (b) => [
        container(b),
        b.hr(),
        b.p("end"),
        container(b),
        b.hr(),
        b.p("end"),
        table(b, ["a1"]),
        b.p("after"),
      ],
      `${markdown}

---

end

${markdown}

---

end

| a1 |
| -- |

after`,
    );
  });

  test.each([
    ["a task list", taskList, "* [x] one\n* [ ] two"],
    ["a quote", quote, "> one\n>\n> two"],
    ["a nested list", nested, "* * one\n* two"],
  ])("keeps %s beside a code block", (_name, container, markdown) => {
    const blocks = (b: TestBuilders): Array<BuiltNode> => [
      container(b),
      table(b, ["a1"]),
      b.hr(),
      b.p("end"),
    ];
    const blocksMarkdown = `${markdown}

| a1 |
| -- |

---

end`;

    expect(fx).toTransformDrop(
      (b) => [...blocks(b), b.code_block("code")],
      text("one", "end"),
      { at: at("code"), copy: true },
      (b) => [...blocks(b), ...blocks(b), b.code_block("code")],
      `${blocksMarkdown}

${blocksMarkdown}

\`\`\`
code
\`\`\``,
    );
  });

  test("adds the paragraph a task list item has to start with", () => {
    const list = (b: TestBuilders, label: string): BuiltNode =>
      b.bullet_list(
        b.task_list_item(
          { checked: true },
          b.p(label),
          b.bullet_list(b.regular_list_item(b.p("one"))),
        ),
      );

    expect(fx).toTransformDrop(
      (b) => [
        list(b, "label"),
        b.hr(),
        b.p("end"),
        table(b, ["a1"]),
        b.p("after"),
      ],
      text("one", "end"),
      { at: at("a1"), copy: true },
      (b) => [
        list(b, "label"),
        b.hr(),
        b.p("end"),
        list(b, ""),
        b.hr(),
        b.p("end"),
        table(b, ["a1"]),
        b.p("after"),
      ],
      `* [x] label
  * one

---

end

* [x] &#x20;
  * one

---

end

| a1 |
| -- |

after`,
    );
  });
});

describe("blocks with an HTML block dropped on a cell", () => {
  const html = createExtensionFixture(new TableExtension(), [
    new GFMExtension(),
    new HTMLExtension(),
  ]);
  const blocks = (b: TestBuilders): Array<BuiltNode> => [
    b.p("one"),
    b.html_block({ value: "<div>x</div>" }),
    b.p("two"),
  ];
  const blocksMarkdown = `one

<div>x</div>

two`;

  test("are copied beside the table", () => {
    expect(html).toTransformDrop(
      (b) => [...blocks(b), table(b, ["a1"]), b.p("after")],
      text("one", "two"),
      { at: at("a1"), copy: true },
      (b) => [...blocks(b), ...blocks(b), table(b, ["a1"]), b.p("after")],
      `${blocksMarkdown}

${blocksMarkdown}

| a1 |
| -- |

after`,
    );
  });

  test("are moved beside the table", () => {
    expect(html).toTransformDrop(
      (b) => [
        b.p("x", "one"),
        ...blocks(b).slice(1),
        table(b, ["a1"]),
        b.p("after"),
      ],
      text("one", "two"),
      { at: at("a1") },
      (b) => [b.p("x"), ...blocks(b), table(b, ["a1"]), b.p("after")],
      `x

${blocksMarkdown}

| a1 |
| -- |

after`,
    );
  });
});

describe("blocks without text dropped on a cell", () => {
  const html = createExtensionFixture(new TableExtension(), [
    new GFMExtension(),
    new HTMLExtension(),
  ]);

  test.each<
    [string, (b: TestBuilders) => Array<BuiltNode>, string, Array<string>]
  >([
    [
      "a rule",
      (b): Array<BuiltNode> => [b.hr()],
      "horizontal_rule",
      ["horizontal_rule"],
    ],
    [
      "an HTML block",
      (b): Array<BuiltNode> => [b.html_block({ value: "<div>x</div>" })],
      "html_block",
      ["html_block"],
    ],
    [
      "a rule in a quote",
      (b): Array<BuiltNode> => [b.blockquote(b.hr())],
      "blockquote",
      ["blockquote"],
    ],
    [
      "the last of several",
      (b): Array<BuiltNode> => [
        b.html_block({ value: "<div>x</div>" }),
        b.hr(),
      ],
      "horizontal_rule",
      ["html_block", "horizontal_rule"],
    ],
  ])("selects %s", (_, blocks, selected, inserted) => {
    const { b } = html;
    const editor = renderProseMirror(
      b.doc(table(b, ["a1"]), b.p("one"), ...blocks(b), b.p("two")),
      { editorProps: { plugins: html.pmu.plugins() } },
    );
    editor.setSelection(
      TextSelection.create(
        editor.doc,
        posOf(editor.doc, "one") + 3,
        posOf(editor.doc, "two"),
      ),
    );

    drop(editor, { at: at("a1") });

    expect(
      editor.doc.content.content.map(({ type }) => type.name),
    ).toStrictEqual(["paragraph", ...inserted, "table", "paragraph"]);
    expect(editor).toHaveSelection(node(selected)(editor.doc));
  });

  test("selects a rule in a quote from outside the editor", () => {
    const editor = renderProseMirror(fx.b.doc(...before(fx.b)), {
      editorProps: { plugins: fx.pmu.plugins() },
    });

    drop(editor, {
      at: at("b1"),
      external: { "text/html": "<blockquote><hr></blockquote>" },
    });

    expect(editor).toHaveSelection(node("blockquote")(editor.doc));
  });
});

describe("a single cell dropped around list items", () => {
  const list = (b: TestBuilders, ...items: Array<string>): BuiltNode =>
    b.bullet_list(
      ...items.map((item) => b.task_list_item({ checked: true }, b.p(item))),
    );

  describe.each([
    ["the cell", cells("a1")],
    ["its text", text("a1")],
  ])("as %s", (_name, select) => {
    test("goes above the list at its start", () => {
      expect(fx).toTransformDrop(
        (b) => [list(b, "one", "two"), table(b, ["a1"]), b.p("after")],
        select,
        { at: at("one", -2), copy: true },
        (b) => [
          b.p("<anchor>a1<head>"),
          list(b, "one", "two"),
          table(b, ["a1"]),
          b.p("after"),
        ],
        `a1

* [x] one
* [x] two

| a1 |
| -- |

after`,
      );
    });

    test("goes between the items, as other text does", () => {
      expect(fx).toTransformDrop(
        (b) => [list(b, "one", "two"), table(b, ["a1"]), b.p("after")],
        select,
        { at: at("two", -2), copy: true },
        (b) => [
          list(b, "one"),
          b.p("<anchor>a1<head>"),
          list(b, "two"),
          table(b, ["a1"]),
          b.p("after"),
        ],
        `* [x] one

a1

* [x] two

| a1 |
| -- |

after`,
      );
    });

    test("goes below the list at its end", () => {
      expect(fx).toTransformDrop(
        (b) => [list(b, "one", "two"), table(b, ["a1"]), b.p("after")],
        select,
        { at: at("two", 5), copy: true },
        (b) => [
          list(b, "one", "two"),
          b.p("<anchor>a1<head>"),
          table(b, ["a1"]),
          b.p("after"),
        ],
        `* [x] one
* [x] two

a1

| a1 |
| -- |

after`,
      );
    });
  });
});

describe("a selection only touching the blocks at its ends", () => {
  const touching =
    (from: string, to: string): Select =>
    (doc) =>
      TextSelection.create(doc, posOf(doc, from) + from.length, posOf(doc, to));

  test("leaves out an empty list item and paragraph", () => {
    const list = (b: TestBuilders, ...items: Array<string>): BuiltNode =>
      b.bullet_list(...items.map((item) => b.regular_list_item(b.p(item))));

    expect(fx).toTransformDrop(
      (b) => [
        list(b, "one", "two"),
        b.p(),
        b.hr(),
        b.p("end"),
        table(b, ["a1"]),
        b.p("after"),
      ],
      touching("one", "end"),
      { at: at("a1"), copy: true },
      (b) => [
        list(b, "one", "two"),
        b.p(),
        b.hr(),
        b.p("end"),
        list(b, "two"),
        b.p(),
        b.hr(),
        table(b, ["a1"]),
        b.p("after"),
      ],
      `* one
* two



---

end

* two



---

| a1 |
| -- |

after`,
    );
  });

  test("leaves out the empty paragraphs around a table in a quote", () => {
    expect(fx).toTransformDrop(
      (b) => [
        b.blockquote(b.p("one"), table(b, ["x"]), b.p("two")),
        table(b, ["a1"]),
        b.p("after"),
      ],
      touching("one", "two"),
      { at: at("a1"), copy: true },
      (b) => [
        b.blockquote(b.p("one"), table(b, ["x"]), b.p("two")),
        b.blockquote(table(b, ["<anchor>x<head>"])),
        table(b, ["a1"]),
        b.p("after"),
      ],
      `> one
>
> | x |
> | - |
>
> two

> | x |
> | - |

| a1 |
| -- |

after`,
    );
  });
});

describe("a table selected with the edges around it, dropped on a code block", () => {
  test.each([
    ["at the start", 0, "a1\ta2\nb1\tb2\nkk\nll"],
    ["inside a line", 1, "k\na1\ta2\nb1\tb2\nk\nll"],
    ["at the end of a line", 2, "kk\na1\ta2\nb1\tb2\nll"],
    ["at the start of a line", 3, "kk\na1\ta2\nb1\tb2\nll"],
    ["at the end", 5, "kk\nll\na1\ta2\nb1\tb2"],
  ])("gets its own lines %s", (_name, offset, code) => {
    const blocks = (b: TestBuilders): Array<BuiltNode> => [
      b.p("before"),
      table(b, ["a1", "a2"], ["b1", "b2"]),
      b.p("after"),
    ];

    expect(fx).toTransformDrop(
      (b) => [...blocks(b), b.code_block("kk\nll")],
      (doc) => TextSelection.create(doc, posOf(doc, "a1"), posOf(doc, "after")),
      { at: at("kk", offset), copy: true },
      (b) => [...blocks(b), b.code_block(code)],
      `before

| a1 | a2 |
| -- | -- |
| b1 | b2 |

after

\`\`\`
${code}
\`\`\``,
    );
  });
});

describe("content dropped from outside the editor", () => {
  const dropped = (cell: string): string => {
    const width = Math.max(2, cell.length);
    return [
      "before\n",
      `| ${"a1".padEnd(width)} | a2 |`,
      `| ${"-".repeat(width)} | -- |`,
      `| ${cell.padEnd(width)} | b2 |`,
      `| ${"c1".padEnd(width)} | c2 |`,
      "\nafter",
    ].join("\n");
  };

  test.each<[string, Record<string, string>, string]>([
    ["paragraphs", { "text/html": "<p>x</p><p>y</p>" }, "x y"],
    ["a list", { "text/html": "<ul><li>x</li><li>y</li></ul>" }, "x y"],
    ["a line break", { "text/html": "x<br>y" }, "x y"],
    ["a heading", { "text/html": "<h1>x</h1>" }, "x"],
    [
      "a single cell",
      { "text/html": "<table><tr><td>x</td></tr></table>" },
      "x",
    ],
    ["one line of text", { "text/plain": "x" }, "x"],
    ["two lines of text", { "text/plain": "x\ny" }, "x y"],
    ["paragraphs of text", { "text/plain": "x\n\ny" }, "x y"],
    ["a heading as text", { "text/plain": "# x" }, "# x"],
    ["a rule as text", { "text/plain": "x\n\n---" }, "x ---"],
    ["`div`s", { "text/html": "<div>x</div><div>y</div>" }, "x y"],
  ])("puts %s in a cell on a single line", (_, external, content) => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: at("b1"), external },
      (b) => [
        b.p("before"),
        table(
          b,
          ["a1", "a2"],
          [`b<anchor>${content}<head>1`, "b2"],
          ["c1", "c2"],
        ),
        b.p("after"),
      ],
      dropped(`b${content}1`),
    );
  });

  test.each<[string, Record<string, string>]>([
    [
      "HTML",
      {
        "text/html":
          "<table><tr><td>x</td><td>y</td></tr><tr><td>1</td><td>2</td></tr></table>",
      },
    ],
    ["Markdown", { "text/plain": "| x | y |\n| - | - |\n| 1 | 2 |" }],
    ["tab-separated text", { "text/plain": "x\ty\n1\t2" }],
  ])("puts a table as %s beside the table", (_, external) => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: at("b1"), external },
      (b) => [
        b.p("before"),
        table(b, ["x", "y"], ["1", "2"]),
        table(b, ...rows),
        b.p("after"),
      ],
      beforeMarkdown.replace(
        "before\n",
        "before\n\n| x | y |\n| - | - |\n| 1 | 2 |\n",
      ),
    );
  });

  describe.each<[string, (doc: ProseMirrorNode) => number, Array<string>]>([
    ["before a row's first cell", at("b1", -1), ["<Z>b1", "b2"]],
    ["between cells", at("b1", 3), ["b1", "<Z>b2"]],
    ["at a row's end", at("b2", 3), ["b1", "b2<Z>"]],
  ])("a single-cell table dropped %s", (_, position, row) => {
    test.each([
      ["text", "Z", "Z"],
      ["a line break", "x<br>y", "x y"],
      ["paragraphs", "<p>x</p><p>y</p>", "x y"],
    ])("keeps every cell when it has %s", (__, html, content) => {
      const cellTexts = row.map((cell) => cell.replace("<Z>", content));

      expect(fx).toTransformDrop(
        before,
        text("before"),
        {
          at: position,
          external: {
            "text/html": `<table><tr><td>${html}</td></tr></table>`,
          },
        },
        (b) => [
          b.p("before"),
          table(
            b,
            ["a1", "a2"],
            row.map((cell) => cell.replace("<Z>", `<anchor>${content}<head>`)),
            ["c1", "c2"],
          ),
          b.p("after"),
        ],
        [
          "before\n",
          `| ${["a1", "a2"].map((cell, i) => cell.padEnd(cellTexts[i].length)).join(" | ")} |`,
          `| ${cellTexts.map((cell) => "-".repeat(cell.length)).join(" | ")} |`,
          `| ${cellTexts.join(" | ")} |`,
          `| ${["c1", "c2"].map((cell, i) => cell.padEnd(cellTexts[i].length)).join(" | ")} |`,
          "\nafter",
        ].join("\n"),
      );
    });
  });

  test("puts an image from a single-cell table in the nearest cell", () => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      {
        at: at("b1", 3),
        external: {
          "text/html": '<table><tr><td><img src="i.png"></td></tr></table>',
        },
      },
      (b) => [
        b.p("before"),
        b.table(
          b.thr(b.th("a1"), b.th("a2")),
          b.tr(
            b.td("b1"),
            b.td("<anchor>", b.img({ src: "i.png" }), "<head>b2"),
          ),
          b.tr(b.td("c1"), b.td("c2")),
        ),
        b.p("after"),
      ],
      `before

| a1 | a2           |
| -- | ------------ |
| b1 | ![](i.png)b2 |
| c1 | c2           |

after`,
    );
  });

  describe.each<[string, (doc: ProseMirrorNode) => number, Array<string>]>([
    ["before the first header cell", at("a1", -1), ["<Z>a1", "a2"]],
    ["between header cells", at("a1", 3), ["a1", "<Z>a2"]],
    ["at the header row's end", at("a2", 3), ["a1", "a2<Z>"]],
  ])("a single-cell table dropped %s", (_, position, header) => {
    test.each([
      ["text", "Z", "Z"],
      ["a line break", "x<br>y", "x y"],
      ["paragraphs", "<p>x</p><p>y</p>", "x y"],
      ["a paragraph with a line break and text", "<p>x<br>y</p>z", "x y z"],
    ])("goes in the nearest cell when it has %s", (__, html, content) => {
      const cellTexts = header.map((cell) => cell.replace("<Z>", content));

      expect(fx).toTransformDrop(
        before,
        text("before"),
        {
          at: position,
          external: {
            "text/html": `<table><tr><td>${html}</td></tr></table>`,
          },
        },
        (b) => [
          b.p("before"),
          table(
            b,
            header.map((cell) =>
              cell.replace("<Z>", `<anchor>${content}<head>`),
            ),
            ["b1", "b2"],
            ["c1", "c2"],
          ),
          b.p("after"),
        ],
        [
          "before\n",
          `| ${cellTexts.join(" | ")} |`,
          `| ${cellTexts.map((cell) => "-".repeat(cell.length)).join(" | ")} |`,
          `| ${["b1", "b2"].map((cell, i) => cell.padEnd(cellTexts[i].length)).join(" | ")} |`,
          `| ${["c1", "c2"].map((cell, i) => cell.padEnd(cellTexts[i].length)).join(" | ")} |`,
          "\nafter",
        ].join("\n"),
      );
    });
  });

  describe.each<
    [string, (doc: ProseMirrorNode) => number, Array<Array<string>>]
  >([
    [
      "between header cells",
      at("a1", 3),
      [
        ["a1", "<Z>a2"],
        ["b1", "b2"],
      ],
    ],
    [
      "between body cells",
      at("b1", 3),
      [
        ["a1", "a2"],
        ["b1", "<Z>b2"],
      ],
    ],
    [
      "in a cell",
      at("a2", 0),
      [
        ["a1", "<Z>a2"],
        ["b1", "b2"],
      ],
    ],
  ])("HTML dropped %s", (_, position, target) => {
    const single = (html: string): string =>
      `<table><tr><td>${html}</td></tr></table>`;

    test.each([
      ["a div", "<div>x y</div>"],
      ["a div with a line break", "<div>x<br>y</div>"],
      ["several divs", "<div>x</div><div>y</div>"],
      ["a section with a paragraph and text", "<section><p>x</p>y</section>"],
      ["cells without a table", "<td>x</td><td>y</td>"],
      ["a cell with divs", single("<div>x</div><div>y</div>")],
      ["a cell with nested divs", single("<div><div>x</div>y</div>")],
      ["a cell after text in a div", `<div>x${single("y")}</div>`],
    ])("goes in the nearest cell when it's %s", (__, html) => {
      const build = (content: string): Array<Array<string>> => [
        ...target.map((row) => row.map((cell) => cell.replace("<Z>", content))),
        ["c1", "c2"],
      ];
      const [header, ...body] = build("x y").map((row) =>
        row.map((cell, i) =>
          cell.padEnd(
            Math.max(...build("x y").map((other) => other[i].length)),
          ),
        ),
      );

      expect(fx).toTransformDrop(
        before,
        text("before"),
        { at: position, external: { "text/html": html } },
        (b) => [
          b.p("before"),
          table(b, ...build("<anchor>x y<head>")),
          b.p("after"),
        ],
        [
          "before\n",
          ...[
            header,
            header.map((cell) => "-".repeat(cell.length)),
            ...body,
          ].map((row) => `| ${row.join(" | ")} |`),
          "\nafter",
        ].join("\n"),
      );
    });
  });

  test("puts blocks with a rule beside the table", () => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: at("b1"), external: { "text/html": "<p>x</p><hr>" } },
      (b) => [
        b.p("before"),
        b.p("<anchor>x<head>"),
        b.hr(),
        table(b, ...rows),
        b.p("after"),
      ],
      beforeMarkdown.replace("before\n", "before\n\nx\n\n---\n"),
    );
  });

  test("puts a line with a tab in a cell as text", () => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: at("b1"), external: { "text/plain": "x\ty" } },
      (b) => [
        b.p("before"),
        table(b, ["a1", "a2"], ["b<anchor>x\ty<head>1", "b2"], ["c1", "c2"]),
        b.p("after"),
      ],
      "before\n\n| a1   | a2 |\n| ---- | -- |\n| bx\ty1 | b2 |\n| c1   | c2 |\n\nafter",
    );
  });

  test("does nothing without any text", () => {
    expect(fx).toTransformDrop(
      before,
      text("before"),
      { at: at("b1"), external: {} },
      before,
      beforeMarkdown,
    );
  });
});
