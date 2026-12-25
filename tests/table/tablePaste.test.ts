import type { Node as ProseMirrorNode } from "prosemirror-model";

import { history, undo } from "prosemirror-history";
import {
  AllSelection,
  NodeSelection,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { ProseMirrorUnified } from "prosemirror-unified";
import { describe, expect, test } from "vitest";
import {
  type PasteInput,
  type ProseMirrorEditor,
  renderProseMirror,
} from "vitest-prosemirror";

import { GFMExtension } from "../../src/GFMExtension";
import { type BuiltNode, createBuilders } from "../utils/fixture";
import { posOf, posOfNode } from "../utils/position";

const pmu = new ProseMirrorUnified([new GFMExtension()]);
const b = createBuilders(pmu.schema());

type Select = (doc: ProseMirrorNode) => Selection;

const doc = b.doc(
  b.p("before"),
  b.table(
    b.thr(b.th({ align: "right" }, "a1"), b.th("a2")),
    b.tr(b.td("b1"), b.td("b2")),
    b.tr(b.td("c1"), b.td("c2")),
  ),
  b.p("after"),
);

const other = b.table(
  b.thr(b.th({ align: "left" }, "x1"), b.th({ align: "center" }, "x2")),
  b.tr(b.td("y1"), b.td(b.strong("y2"))),
);
const source = b.doc(b.p("text"), other, b.p("end"));

function cells(from: string, to = from): Select {
  return (node) =>
    CellSelection.create(node, posOf(node, from) - 1, posOf(node, to) - 1);
}

function copied(select: Select, node = source): PasteInput {
  const editor = mount(node, select);
  return { ...editor.copy() };
}

function cut(editor: ProseMirrorEditor): PasteInput {
  const data = new Map<string, string>();
  const clipboardData = {
    clearData: (): void => {
      data.clear();
    },
    setData: (type: string, value: string): void => {
      data.set(type, value);
    },
  };
  editor.element("table").dispatchEvent(
    Object.assign(new Event("cut", { bubbles: true, cancelable: true }), {
      clipboardData,
    }),
  );
  return {
    html: data.get("text/html") ?? "",
    text: data.get("text/plain") ?? "",
  };
}

function mount(node: ProseMirrorNode, select: Select): ProseMirrorEditor {
  const editor = renderProseMirror(node, {
    editorProps: { plugins: [...pmu.plugins(), history()] },
  });
  editor.setSelection(select(node));
  return editor;
}

function selectedText({ state }: ProseMirrorEditor): string {
  const { content } = state.selection.content();
  return content.textBetween(0, content.size, "|");
}

function tableMarkdown(editor: ProseMirrorEditor): string {
  return pmu
    .serialize(editor.doc)
    .replace(/^before\n{2}/u, "")
    .replace(/\n{2}after\n$/u, "");
}

function text(from: string, offset = 0, length = 0): Select {
  return (node) =>
    TextSelection.create(
      node,
      posOf(node, from) + offset,
      posOf(node, from) + offset + length,
    );
}

const tableNode: Select = (node) =>
  NodeSelection.create(node, node.child(0).nodeSize);

describe("a grid into cells", () => {
  test.each<[string, PasteInput, Select, string, string]>([
    [
      "a whole table as Markdown at a caret",
      "| x1 | x2 |\n| :- | -- |\n| y1 | y2 |",
      text("a1", 1),
      "| x1 | x2 |\n| -: | -- |\n| y1 | y2 |\n| c1 | c2 |",
      "x1|x2|y1|y2",
    ],
    [
      "a table with a caption",
      {
        html: "<table><caption>x</caption><tr><th>x1</th></tr><tr><td>y1</td></tr></table>",
      },
      text("a1", 1),
      "| x1 | a2 |\n| -: | -- |\n| y1 | b2 |\n| c1 | c2 |",
      "x1|y1",
    ],
    [
      "a table with a caption over selected cells",
      {
        html: "<table><caption>x</caption><tr><th>x1</th></tr></table>",
      },
      cells("b1", "b2"),
      "| a1 | a2 |\n| -: | -- |\n| x1 | x1 |\n| c1 | c2 |",
      "x1|x1",
    ],
    [
      "a whole table copied as a node",
      copied(tableNode),
      text("b1"),
      "| a1 | a2     |\n| -: | ------ |\n| x1 | x2     |\n| y1 | **y2** |",
      "x1|x2|y1|y2",
    ],
    [
      "a whole table copied as cells",
      copied(cells("x1", "y2")),
      text("b1"),
      "| a1 | a2     |\n| -: | ------ |\n| x1 | x2     |\n| y1 | **y2** |",
      "x1|x2|y1|y2",
    ],
    [
      "a whole table from another page",
      { html: "<table><tr><td>x1</td><td>x2</td></tr></table>" },
      text("b1"),
      "| a1 | a2 |\n| -: | -- |\n| x1 | x2 |\n| c1 | c2 |",
      "x1|x2",
    ],
    [
      "a header cell into the body",
      copied(cells("x2")),
      text("b2"),
      "| a1 | a2 |\n| -: | -- |\n| b1 | x2 |\n| c1 | c2 |",
      "x2",
    ],
    [
      "a body row into the header",
      copied(cells("y1", "y2")),
      text("a1"),
      "| y1 | **y2** |\n| -: | ------ |\n| b1 | b2     |\n| c1 | c2     |",
      "y1|y2",
    ],
    [
      "a column",
      copied(cells("x1", "y1")),
      text("a2"),
      "| a1 | x1 |\n| -: | -- |\n| b1 | y1 |\n| c1 | c2 |",
      "x1|y1",
    ],
    [
      "a grid past the last row and column",
      copied(cells("x1", "y2")),
      text("c2"),
      "| a1 | a2 |        |\n| -: | -- | ------ |\n| b1 | b2 |        |\n| c1 | x1 | x2     |\n|    | y1 | **y2** |",
      "x1|x2|y1|y2",
    ],
    [
      "a cell over more cells",
      copied(cells("x1")),
      cells("c2", "b1"),
      "| a1 | a2 |\n| -: | -- |\n| x1 | x1 |\n| x1 | x1 |",
      "x1|x1|x1|x1",
    ],
    [
      "a row over more rows",
      copied(cells("x1", "x2")),
      cells("a1", "c2"),
      "| x1 | x2 |\n| -: | -- |\n| x1 | x2 |\n| x1 | x2 |",
      "x1|x2|x1|x2|x1|x2",
    ],
    [
      "a grid over fewer cells",
      copied(cells("x1", "y2")),
      cells("b1"),
      "| a1 | a2     |\n| -: | ------ |\n| x1 | x2     |\n| y1 | **y2** |",
      "x1|x2|y1|y2",
    ],
    [
      "a grid wider and shorter than the selected cells",
      copied(cells("x1", "x2")),
      cells("a2", "c2"),
      "| a1 | x1 | x2 |\n| -: | -- | -- |\n| b1 | x1 | x2 |\n| c1 | x1 | x2 |",
      "x1|x2|x1|x2|x1|x2",
    ],
    [
      "a ragged table",
      {
        html: "<table><tr><td>x1</td></tr><tr><td>y1</td><td>y2</td></tr></table>",
      },
      text("b1"),
      "| a1 | a2 |\n| -: | -- |\n| x1 |    |\n| y1 | y2 |",
      "x1||y1|y2",
    ],
  ])("pastes %s", (_, content, select, markdown, selected) => {
    const editor = mount(doc, select);
    editor.paste(content);

    expect(tableMarkdown(editor)).toBe(markdown);
    expect(editor.state.selection).toBeInstanceOf(CellSelection);
    expect(selectedText(editor)).toBe(selected);

    editor.doc.check();

    expect(editor.command(undo)).toBe(true);
    expect(editor.doc).toEqualProseMirrorNode(doc);
  });
});

describe("other content into cells", () => {
  const original = "| a1 | a2 |\n| -: | -- |\n| b1 | b2 |\n| c1 | c2 |";
  const withB1 = (content: string): string => {
    const width = Math.max(2, content.length);
    return [
      `| ${"a1".padStart(width)} | a2 |`,
      `| ${"-".repeat(width - 1)}: | -- |`,
      `| ${content.padStart(width)} | b2 |`,
      `| ${"c1".padStart(width)} | c2 |`,
    ].join("\n");
  };

  test.each<[string, PasteInput, string]>([
    ["text", "x", "bx1"],
    ["Markdown", "**x**", "b**x**1"],
    ["a word copied from a cell", copied(text("x1", 0, 1)), "bx1"],
    ["a word copied from a paragraph", copied(text("text", 0, 1)), "bt1"],
    ["two lines of text", "x\ny", "bx y1"],
    ["two paragraphs of text", "x\n\ny", "bx y1"],
    ["a heading as text", "# Title", "b# Title1"],
    ["a horizontal rule as text", "---", "b---1"],
    ["a list as text", "* x\n* y\n", "b\\* x \\* y1"],
    [
      "a heading as HTML",
      { html: "<h1>Title</h1>", text: "# Title" },
      "bTitle1",
    ],
    ["a list as HTML", { html: "<ul><li>x</li><li>y</li></ul>" }, "bx y1"],
    ["paragraphs as HTML", { html: "<p>x</p><p>y</p>" }, "bx y1"],
    ["a line break as HTML", { html: "x<br>y" }, "bx y1"],
    ["a horizontal rule as HTML", { html: "<hr>" }, "b1"],
    ["a `div`", { html: "<div>x</div>" }, "bx1"],
    [
      "`div`s with text and blocks",
      { html: "<div>x<p>y</p></div><div><div>z</div></div>" },
      "bx y z1",
    ],
    [
      "plain text",
      { html: "<b>x</b>", plainText: true, text: "**x**" },
      "b\\*\\*x\\*\\*1",
    ],
  ])("pastes %s at a caret", (_, content, markdown) => {
    const editor = mount(doc, text("b1", 1));
    editor.paste(content);

    expect(tableMarkdown(editor)).toBe(withB1(markdown));
  });

  test("a URL over text links it", () => {
    const editor = mount(doc, text("b1", 0, 2));
    editor.paste("https://a.test");

    expect(tableMarkdown(editor)).toBe(withB1("[b1](https://a.test)"));
  });

  test("a URL over selected cells replaces them", () => {
    const editor = mount(doc, cells("b1"));
    editor.paste("https://a.test");

    expect(editor.doc.child(1).child(1).textContent).toBe("https://a.testb2");
  });

  test.each<[string, PasteInput]>([
    ["text", "x"],
    ["a heading as text", "# x"],
    ["paragraphs", { html: "<p>x</p><p>y</p>" }],
  ])("%s goes into every selected cell", (_, content) => {
    const editor = mount(doc, cells("b1", "c2"));
    editor.paste(content);

    const [, first, second] = editor.doc.child(1).children;

    expect(first.child(0).textContent).toMatch(/x/u);
    expect(first.child(1)).toEqualProseMirrorNode(first.child(0));
    expect(second).toEqualProseMirrorNode(first);
    expect(editor.state.selection).toBeInstanceOf(CellSelection);
  });

  test("text replaces a selected image", () => {
    const node = b.doc(
      b.p("before"),
      b.table(b.thr(b.th("a", b.img({ src: "i.png" }), "b"))),
      b.p("after"),
    );
    const editor = mount(node, (current) =>
      NodeSelection.create(current, posOf(current, "a") + 1),
    );
    editor.paste("x");

    expect(tableMarkdown(editor)).toBe("| axb |\n| --- |");
  });

  test("text in inline code stays literal", () => {
    const node = b.doc(
      b.p("before"),
      b.table(b.thr(b.th(b.code("ab")))),
      b.p("after"),
    );
    const editor = mount(node, text("ab", 1));
    editor.paste("# x\n**y**");

    expect(editor.doc.child(1)).toEqualProseMirrorNode(
      b.table(b.thr(b.th(b.code("a# x **y**b")))),
    );
  });

  test("nothing changes for an empty clipboard", () => {
    const editor = mount(doc, text("b1", 1));
    editor.paste({ files: [new File([], "a.png")] });

    expect(tableMarkdown(editor)).toBe(original);
  });

  test.each([
    ["body cells", "b1", "b2"],
    ["header cells", "a1", "a2"],
    ["a column", "a1", "c1"],
  ])("selected %s don't change for an empty clipboard", (_, from, to) => {
    const editor = mount(doc, cells(from, to));
    editor.paste({ files: [new File([], "a.png")] });

    expect(tableMarkdown(editor)).toBe(original);
    expect(editor.state.selection).toBeInstanceOf(CellSelection);
  });

  test("selected cells don't change for HTML without content", () => {
    const editor = mount(doc, cells("a1", "b1"));
    editor.paste({ html: "<style>a {}</style>" });

    expect(tableMarkdown(editor)).toBe(original);
  });
});

describe("a table between blank paragraphs", () => {
  const plain = b.table(
    b.thr(b.th("x1"), b.th("x2")),
    b.tr(b.td("y1"), b.td("y2")),
  );
  const pasted = "| x1 | x2 |\n| -: | -- |\n| y1 | y2 |\n| c1 | c2 |";
  const around: Select = (node) =>
    TextSelection.create(node, 1, node.content.size - 1);

  test.each<[string, PasteInput]>([
    ["empty paragraphs", copied(around, b.doc(b.p(), plain, b.p()))],
    [
      "the edges of paragraphs",
      copied(
        (node) =>
          TextSelection.create(node, posOf(node, "ab") + 2, posOf(node, "cd")),
        b.doc(b.p("ab"), plain, b.p("cd")),
      ),
    ],
    [
      "a paragraph of a space",
      {
        html: "<table><tr><th>x1</th><th>x2</th></tr><tr><td>y1</td><td>y2</td></tr></table><p>&nbsp;</p>",
      },
    ],
    [
      "a paragraph of a line break",
      {
        html: "<p><br></p><table><tr><th>x1</th><th>x2</th></tr><tr><td>y1</td><td>y2</td></tr></table>",
      },
    ],
  ])("with %s is pasted into cells as a grid", (_, content) => {
    const editor = mount(doc, text("a1", 1));
    editor.paste(content);

    expect(tableMarkdown(editor)).toBe(pasted);
  });

  test.each([
    ["text", b.doc(b.p("ab"), plain, b.p())],
    ["two tables", b.doc(b.p(), plain, plain, b.p())],
  ])("with %s is pasted into a cell as a line", (_, node) => {
    const editor = mount(doc, text("a1", 2));
    editor.paste(copied(around, node));

    expect(tableMarkdown(editor).split("\n")).toHaveLength(4);
    expect(editor.doc.child(1).child(0).child(0).textContent).toContain(
      "x1 x2 y1 y2",
    );
  });
});

describe("a grid outside a table", () => {
  const aligned = pmu.serialize(b.doc(other)).trim();

  test.each<[string, PasteInput, string]>([
    ["a whole table", copied(tableNode), aligned],
    ["all cells", copied(cells("x1", "y2")), aligned],
    [
      "the header row",
      copied(cells("x1", "x2")),
      aligned.split("\n").slice(0, 2).join("\n"),
    ],
    [
      "a body row",
      copied(cells("y1", "y2")),
      "| y1 | **y2** |\n| -- | ------ |",
    ],
    ["a cell", copied(cells("y1")), "| y1 |\n| -- |"],
  ])("%s becomes a table", (_, content, markdown) => {
    const editor = mount(b.doc(b.p("before"), b.p(), b.p("after")), (node) =>
      TextSelection.create(node, 9),
    );
    editor.paste(content);

    expect(
      tableMarkdown(editor).replace(/ {2,}/gu, " ").replace(/-+/gu, "-"),
    ).toBe(markdown.replace(/ {2,}/gu, " ").replace(/-+/gu, "-"));
    expect(editor).toHaveSelection(posOf(editor.doc, "after"));
  });

  const plain = b.table(b.thr(b.th("x1")), b.tr(b.td("y1")));
  const grid = copied(cells("x1", "y1"), b.doc(b.p(), plain, b.p()));

  test.each<[string, Array<BuiltNode>, Select, Array<BuiltNode>, string]>([
    [
      "splits a paragraph",
      [b.p("ab")],
      text("ab", 1),
      [b.p("a"), plain, b.p("b")],
      "b",
    ],
    [
      "goes before a paragraph",
      [b.p("ab")],
      text("ab"),
      [b.p(), plain, b.p("ab")],
      "ab",
    ],
    [
      "goes after a paragraph",
      [b.p("ab")],
      text("ab", 2),
      [b.p("ab"), plain, b.p()],
      "",
    ],
    [
      "replaces the only paragraph",
      [b.p()],
      (node): Selection => TextSelection.create(node, 1),
      [b.p(), plain, b.p()],
      "",
    ],
    [
      "replaces selected text",
      [b.p("abc")],
      text("abc", 1, 1),
      [b.p("a"), plain, b.p("c")],
      "c",
    ],
    [
      "goes into a list item",
      [b.ul(b.li(b.p("ab")), b.li(b.p("c")))],
      text("ab", 2),
      [b.ul(b.li(b.p("ab"), plain), b.li(b.p("c")))],
      "c",
    ],
    [
      "goes before a list item's first paragraph",
      [b.ul(b.li(b.p("ab")))],
      text("ab"),
      [b.p(), b.ul({ spread: true }, b.li(plain, b.p("ab")))],
      "ab",
    ],
    [
      "replaces a selected table",
      [b.p("a"), other, b.p("b")],
      (node): Selection => NodeSelection.create(node, 3),
      [b.p("a"), plain, b.p("b")],
      "b",
    ],
    [
      "replaces a selection over a table",
      [b.p("ab"), other, b.p("cd")],
      (node): Selection =>
        TextSelection.create(
          node,
          posOf(node, "ab") + 1,
          posOf(node, "cd") + 1,
        ),
      [b.p("a"), plain, b.p("d")],
      "d",
    ],
    [
      "replaces a whole list before a table",
      [b.ul(b.li(b.p("ab")), b.li(b.p("cd"))), other, b.p("ef")],
      (node): Selection =>
        TextSelection.create(node, posOf(node, "ab"), posOf(node, "cd") + 2),
      [b.p(), plain, other, b.p("ef")],
      "ef",
    ],
  ])("%s", (_, before, select, after, caretIn) => {
    const editor = mount(b.doc(...before), select);
    editor.paste(grid);

    expect(editor.doc).toEqualProseMirrorNode(b.doc(...after));
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$head.parent.textContent).toBe(caretIn);
  });

  test("a grid in a code block is pasted as text", () => {
    const editor = mount(b.doc(b.code_block("ab")), text("ab", 1));
    editor.paste({ ...(grid as { html: string; text: string }) });

    expect(editor.doc.childCount).toBe(1);
    expect(editor.doc.child(0).type.name).toBe("code_block");
  });

  test.each([
    [
      "a table",
      "<table><tr><td>x1</td><td><b>x2</b></td></tr><tr><td>y1</td></tr></table>",
      "x1\tx2\ny1\t",
    ],
    [
      "a table with a caption",
      "<table><caption>x</caption><tr><td>y</td></tr></table>",
      "x\ny",
    ],
    [
      "a table in a quote among other content",
      "<h1>x</h1><blockquote><p>y</p><table><tr><td>z1</td><td>z2</td></tr></table></blockquote>",
      "x\ny\nz1\tz2",
    ],
    [
      "a table and a hard break",
      "<p>x<br>y</p><table><tr><td>z1</td><td>z2</td></tr></table>",
      "x\ny\nz1\tz2",
    ],
  ])(
    "%s without plain text in the clipboard is text in a code block",
    (_, html, expected) => {
      const editor = mount(
        b.doc(b.code_block("abc"), b.p("d")),
        text("abc", 1, 1),
      );
      editor.paste({ html });

      expect(editor.doc).toEqualProseMirrorNode(
        b.doc(b.code_block(`a${expected}c`), b.p("d")),
      );
      expect(editor).toHaveSelection(2 + expected.length);
    },
  );

  test.each([
    ["at the start", 0, "x1\tx2\ny1\ty2\nab\ncd"],
    ["inside a line", 1, "a\nx1\tx2\ny1\ty2\nb\ncd"],
    ["at the end of a line", 2, "ab\nx1\tx2\ny1\ty2\ncd"],
    ["at the start of a line", 3, "ab\nx1\tx2\ny1\ty2\ncd"],
    ["at the end", 5, "ab\ncd\nx1\tx2\ny1\ty2"],
  ])(
    "a table copied with the edges around it gets its own lines %s of code",
    (_, offset, expected) => {
      const editor = mount(b.doc(b.code_block("ab\ncd"), b.p("e")), (node) =>
        TextSelection.create(node, 1 + offset),
      );
      editor.paste({
        html: "<p></p><table><tr><td>x1</td><td>x2</td></tr><tr><td>y1</td><td>y2</td></tr></table><p></p>",
      });

      expect(editor.doc).toEqualProseMirrorNode(
        b.doc(b.code_block(expected), b.p("e")),
      );
    },
  );

  describe("with an image, without plain text in the clipboard", () => {
    const image = b.img({ src: "i.png" });
    const imageTable = b.table(b.thr(b.th(image)));
    const imageInCell = b.doc(b.p(), b.table(b.thr(b.th("a", image))), b.p());
    const imageOnly: Select = (node) =>
      TextSelection.create(node, posOf(node, "a") + 1, posOf(node, "a") + 2);
    const quoted = b.doc(b.p(), b.blockquote(imageTable), b.p());

    test.each<[string, PasteInput, number, number, Array<ProseMirrorNode>]>([
      [
        "an image from a cell goes before code",
        copied(imageOnly, imageInCell),
        2,
        0,
        [b.p(image), b.code_block("code")],
      ],
      [
        "an image from a cell goes after code",
        copied(imageOnly, imageInCell),
        4,
        0,
        [b.code_block("code"), b.p(image)],
      ],
      [
        "an image from a cell replaces selected code",
        copied(imageOnly, imageInCell),
        1,
        2,
        [b.p(image), b.code_block("ce")],
      ],
      [
        "an image from a cell of a table in a quote goes beside code",
        copied((node) => TextSelection.create(node, 6, 7), quoted),
        2,
        0,
        [b.p(image), b.code_block("code")],
      ],
    ])("%s", (_, input, offset, length, after) => {
      expect(input).toMatchObject({ text: "" });

      const editor = mount(
        b.doc(b.code_block("code"), b.p("d")),
        text("code", offset, length),
      );
      editor.paste(input);

      expect(editor.doc).toEqualProseMirrorNode(b.doc(...after, b.p("d")));
      expect(editor).toHaveSelection(posOfNode(editor.doc, "image") + 1);
    });

    test("a table goes beside code", () => {
      const editor = mount(b.doc(b.code_block("code")), text("code", 4));
      editor.paste({
        html: '<table><tr><th><img src="i.png"></th></tr></table>',
      });

      expect(editor.doc).toEqualProseMirrorNode(
        b.doc(b.code_block("code"), imageTable, b.p()),
      );
      expect(editor).toHaveSelection(editor.doc.content.size - 1);
    });
  });

  test("a table over code and a part of the next paragraph is text in the code block", () => {
    const editor = mount(b.doc(b.code_block("code"), b.p("para")), (node) =>
      TextSelection.create(node, posOf(node, "code"), posOf(node, "para") + 2),
    );
    editor.paste({
      html: "<table><tr><td>x1</td><td>x2</td></tr><tr><td>y1</td><td>y2</td></tr></table>",
    });

    expect(editor.doc).toEqualProseMirrorNode(
      b.doc(b.code_block("x1\tx2\ny1\ty2ra")),
    );
  });

  test("a table with a caption is pasted after it", () => {
    const editor = mount(b.doc(b.p("ab"), b.p(), b.p("cd")), (node) =>
      TextSelection.create(node, 5),
    );
    editor.paste({
      html: "<table><caption>x</caption><tr><th>x1</th></tr><tr><td>y1</td></tr></table>",
    });

    expect(editor.doc).toEqualProseMirrorNode(
      b.doc(b.p("ab"), b.p("x"), plain, b.p("cd")),
    );
  });

  test("a table among other content is pasted with it", () => {
    const editor = mount(doc, text("after", 5));
    editor.paste("x\n\n| y |\n| - |\n\nz");

    expect(pmu.serialize(editor.doc)).toMatch(
      /\n{2}afterx\n{2}\| y \|\n\| - \|\n{2}z\n$/u,
    );
  });
});

describe("a word copied from a cell, without text to paste it into", () => {
  const targets = b.doc(b.p("a"), b.hr(), b.p("c"));
  const everything: Select = (node) => new AllSelection(node);
  const wordTable = b.table(b.thr(b.th("a word")));
  const word = text("word", 0, 4);

  test.each<[string, ProseMirrorNode, Select]>([
    ["the whole document", targets, everything],
    [
      "a horizontal rule",
      targets,
      (node): Selection => NodeSelection.create(node, 3),
    ],
    ["a table", doc, tableNode],
  ])("over %s pastes as from a paragraph", (_, target, select) => {
    const editor = mount(target, select);
    editor.paste(copied(word, b.doc(b.p(), wordTable, b.p())));
    const expected = mount(target, select);
    expected.paste(copied(word, b.doc(b.p("a word"))));

    expect(editor.doc).toEqualProseMirrorNode(expected.doc);
    expect(editor).toHaveSelection(expected.state.selection);
  });

  test("keeps the list item it was copied with, as from a paragraph", () => {
    const editor = mount(targets, everything);
    editor.paste(copied(word, b.doc(b.ul(b.li(b.p("x"), wordTable)), b.p())));
    const expected = mount(targets, everything);
    expected.paste(copied(word, b.doc(b.ul(b.li(b.p("a word"))))));

    expect(editor.doc).toEqualProseMirrorNode(expected.doc);
  });

  test("a whole cell still pastes as a table", () => {
    const editor = mount(targets, everything);
    editor.paste(copied(cells("a word"), b.doc(b.p(), wordTable, b.p())));

    expect(editor.doc).toEqualProseMirrorNode(b.doc(b.p(), wordTable, b.p()));
  });
});

describe("cut cells", () => {
  test.each<[string, string, string, string]>([
    ["a row", "b1", "b2", "| a1 | a2 |\n| -: | -- |\n|    |    |\n| c1 | c2 |"],
    [
      "a column",
      "a1",
      "c1",
      "|    | a2 |\n| -: | -- |\n|    | b2 |\n|    | c2 |",
    ],
    [
      "some cells",
      "b1",
      "c2",
      "| a1 | a2 |\n| -: | -- |\n|    |    |\n|    |    |",
    ],
    [
      "one cell",
      "b2",
      "b2",
      "| a1 | a2 |\n| -: | -- |\n| b1 |    |\n| c1 | c2 |",
    ],
    [
      "every cell",
      "a1",
      "c2",
      "|    |   |\n| -: | - |\n|    |   |\n|    |   |",
    ],
  ])("%s: still selected, and restored by pasting", (_, from, to, expected) => {
    expect.hasAssertions();

    for (const select of [cells(from, to), cells(to, from)]) {
      const editor = mount(doc, select);
      const { $from, ranges } = select(doc);
      const data = cut(editor);
      const { selection } = editor.state;

      expect(tableMarkdown(editor)).toBe(expected);
      expect(selection).toBeInstanceOf(CellSelection);
      expect(selection.ranges).toHaveLength(ranges.length);
      expect(selection.$from.index(1)).toBe($from.index(1));
      expect(selection.$from.index(2)).toBe($from.index(2));

      editor.paste(data);

      expect(editor.doc).toEqualProseMirrorNode(doc);
    }
  });

  test("cutting them is one undo step", () => {
    const editor = mount(doc, cells("b1", "b2"));
    cut(editor);

    expect(editor.command(undo)).toBe(true);
    expect(editor.doc).toEqualProseMirrorNode(doc);
    expect(selectedText(editor)).toBe("b1|b2");
  });

  test("a word cut from a cell leaves a caret", () => {
    const editor = mount(doc, text("b1", 0, 2));
    cut(editor);

    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.empty).toBe(true);
  });
});

describe("tab-separated text", () => {
  const outside = (content: PasteInput): string => {
    const editor = mount(b.doc(b.p()), (node) => TextSelection.create(node, 1));
    editor.paste(content);
    return pmu.serialize(editor.doc).trim();
  };

  test.each<[string, string, string]>([
    ["rows", "x\ty\n1\t2\n", "| x | y |\n| - | - |\n| 1 | 2 |"],
    [
      "Windows line endings",
      "x\ty\r\n1\t2\r\n",
      "| x | y |\n| - | - |\n| 1 | 2 |",
    ],
    [
      "empty cells at the edges",
      "\tx\n1\t\n\t2",
      "|   | x |\n| - | - |\n| 1 |   |\n|   | 2 |",
    ],
    [
      "quoted cells",
      'x\ty\n1\t"a ""b""\nc"\n"d"\t2',
      '| x   | y       |\n| --- | ------- |\n| 1   | a "b" c |\n| "d" | 2       |',
    ],
    [
      "Markdown syntax, kept literally",
      "x\t*y*\n1\t2",
      "| x | \\*y\\* |\n| - | ----- |\n| 1 | 2     |",
    ],
  ])("becomes a table with %s", (_, content, markdown) => {
    expect(outside(content)).toBe(markdown);
  });

  test.each<[string, PasteInput]>([
    ["a single line", "x\ty"],
    ["rows of different lengths", "x\ty\n1"],
    ["indented lines", "\tx\n\ty"],
    ["a bulleted list", "-\tx\n-\ty"],
    ["a numbered list", "1.\tx\n2.\ty"],
    ["a list from a word processor", "•\tx\n•\ty"],
    ["a plain-text paste", { plainText: true, text: "x\ty\n1\t2" }],
  ])("stays as it is for %s", (_, content) => {
    expect(outside(content)).not.toMatch(/\|/u);
  });

  test("a Markdown table with tabs is read as Markdown", () => {
    expect(outside("|\tx\t|\ty\t|\n|\t-\t|\t-\t|")).toBe(
      "| x | y |\n| - | - |",
    );
  });

  test.each<[string, PasteInput, string]>([
    [
      "rows",
      "x\ty\n1\t2",
      "| a1 | a2 |\n| -: | -- |\n|  x | y  |\n|  1 | 2  |",
    ],
    ["a line", "x\ty", "| a1 | a2 |\n| -: | -- |\n|  x | y  |\n| c1 | c2 |"],
    [
      "a plain-text paste",
      { html: "<p>z</p>", plainText: true, text: "x\ty" },
      "| a1 | a2 |\n| -: | -- |\n|  x | y  |\n| c1 | c2 |",
    ],
  ])("fills cells with %s", (_, content, markdown) => {
    const editor = mount(doc, text("b1", 1));
    editor.paste(content);

    expect(tableMarkdown(editor)).toBe(markdown);
  });

  test("stays literal in inline code", () => {
    const node = b.doc(b.p(b.code("ab")));
    const editor = mount(node, text("ab", 1));
    editor.paste("x\ty\n1\t2");

    expect(editor.doc.textContent).toContain("x\ty");
    expect(pmu.serialize(editor.doc)).not.toMatch(/\|/u);
  });
});

describe("a table from another application", () => {
  test("in a `div` fills cells", () => {
    const editor = mount(doc, text("b1"));
    editor.paste({
      html: "<div><table><tr><td>x</td><td>y</td></tr></table></div>",
    });

    expect(tableMarkdown(editor)).toBe(
      "| a1 | a2 |\n| -: | -- |\n|  x | y  |\n| c1 | c2 |",
    );
  });

  const boldRow = {
    html: "<table><tr><td><b>x</b></td><td><b>y</b></td></tr></table>",
  };

  test("keeps a bold first row in the body", () => {
    const editor = mount(doc, text("b1"));
    editor.paste(boldRow);

    expect(tableMarkdown(editor)).toBe(
      "|    a1 | a2    |\n| ----: | ----- |\n| **x** | **y** |\n|    c1 | c2    |",
    );
  });

  test("loses the bold of a first row in the header", () => {
    const editor = mount(doc, text("a1"));
    editor.paste(boldRow);

    expect(tableMarkdown(editor)).toBe(
      "|  x | y  |\n| -: | -- |\n| b1 | b2 |\n| c1 | c2 |",
    );
  });

  test("keeps the bold header of a table copied in the editor", () => {
    const bold = b.doc(
      b.p("text"),
      b.table(b.thr(b.th(b.strong("x1")), b.th("x2"))),
      b.p("end"),
    );
    const editor = mount(b.doc(b.p("y")), (node) => TextSelection.atEnd(node));
    editor.paste(copied(tableNode, bold));

    expect(pmu.serialize(editor.doc)).toContain("| **x1** | x2 |");
  });

  test("a single cell is pasted as its text", () => {
    const html = "<table>\n<tr>\n<td>x</td>\n</tr>\n</table>";
    const paragraph = mount(b.doc(b.p("ab")), text("ab", 1));
    paragraph.paste({ html, text: "x\r\n" });

    expect(pmu.serialize(paragraph.doc)).toBe("axb\n");

    const cell = mount(doc, text("b1", 1));
    cell.paste({ html });

    expect(cell.doc.child(1).child(1).textContent).toBe("bx1b2");
  });
});
