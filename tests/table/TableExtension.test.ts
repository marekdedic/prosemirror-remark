import { undoInputRule } from "prosemirror-inputrules";
import { DOMParser, type Node as ProseMirrorNode } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowBefore,
  CellSelection,
  deleteRow,
  mergeCells,
  tableNodeTypes,
  toggleHeaderRow,
} from "prosemirror-tables";
import { ProseMirrorUnified } from "prosemirror-unified";
import { describe, expect, test, vi } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { BreakExtension } from "../../src/extensions/BreakExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { RootExtension } from "../../src/extensions/RootExtension";
import { TextExtension } from "../../src/extensions/TextExtension";
import { HTMLInlineExtension } from "../../src/html/HTMLInlineExtension";
import { ImageExtension } from "../../src/image/ImageExtension";
import { ImageReferenceExtension } from "../../src/image/ImageReferenceExtension";
import { LinkExtension } from "../../src/link/LinkExtension";
import { LinkReferenceExtension } from "../../src/link/LinkReferenceExtension";
import { UnorderedListExtension } from "../../src/list/UnorderedListExtension";
import { TableExtension } from "../../src/table/TableExtension";
import {
  type BuiltNode,
  createExtensionFixture,
  type TestBuilders,
} from "../utils/fixture";
import { handleTextInput } from "../utils/input";
import { u } from "../utils/unist";

describe("TableExtension", () => {
  const fx = createExtensionFixture(new TableExtension(), [
    new LinkReferenceExtension(),
    new LinkExtension(),
    new ItalicExtension(),
    new BoldExtension(),
    new BreakExtension(),
    new HTMLInlineExtension(),
    new ImageReferenceExtension(),
    new ImageExtension(),
    new InlineCodeExtension(),
    new UnorderedListExtension(),
  ]);

  test("handles the `table` unist node", () => {
    expect(fx).toHandleUnistNode("table");
  });

  test("provides the `table` ProseMirror node", () => {
    expect(fx).toProvideNode("table");
  });

  test("includes paragraphs to put around tables", () => {
    const pmu = new ProseMirrorUnified([
      new RootExtension(),
      new TextExtension(),
      new TableExtension(),
    ]);

    expect(pmu.schema().topNodeType.contentMatch.defaultType?.name).toBe(
      "paragraph",
    );
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) =>
        b.table(
          b.thr(b.th({ align: "right" }, "a"), b.th("b")),
          b.tr(b.td("c"), b.td("d"), b.td("e")),
          b.tr(b.td("f")),
        ),
      [
        u(
          "table",
          { align: ["right", null] },
          u("tableRow", u("tableCell", "a"), u("tableCell", "b")),
          u("tableRow", u("tableCell", "c"), u("tableCell", "d")),
          u("tableRow", u("tableCell", "f")),
        ),
      ],
    );
  });

  describe("schema", () => {
    test("new rows are body rows", () => {
      expect(tableNodeTypes(fx.schema).row).toBe(fx.schema.nodes["table_row"]);
    });

    test("cells allow every inline node except hard breaks", () => {
      const { contentMatch } = fx.schema.nodes["table_cell"];

      expect(
        Object.values(fx.schema.nodes)
          .filter((type) => type.isInline)
          .filter((type) => contentMatch.matchType(type) === null)
          .map((type) => type.name),
      ).toStrictEqual(["hard_break"]);
    });
  });

  describe("upstream commands", () => {
    const { b } = fx;
    const state = (
      table: BuiltNode,
      anchor: number,
      head = anchor,
    ): EditorState => {
      const doc = b.doc(table);
      return EditorState.create({
        doc,
        selection: CellSelection.create(doc, anchor, head),
      });
    };
    const table = b.table(
      b.thr(b.th("a"), b.th("b")),
      b.tr(b.td("c"), b.td("d")),
    );
    const run = (
      before: EditorState,
      command: typeof mergeCells,
    ): ProseMirrorNode => {
      let { doc } = before;
      command(before, (tr) => {
        ({ doc } = tr);
      });
      return doc;
    };

    test("merging cells throws", () => {
      expect(() => run(state(table, 2, 5), mergeCells)).toThrow("merged cells");
    });

    test("toggling the header row throws", () => {
      expect(() => run(state(table, 2), toggleHeaderRow)).toThrow(
        "Invalid content",
      );
    });

    test("adding a row before the header splits the table", () => {
      expect(run(state(table, 2), addRowBefore)).toEqualProseMirrorNode(
        b.doc(b.table(b.thr(b.th()), b.tr(b.td(), b.td())), table),
      );
    });

    test("deleting the header row adds an empty one", () => {
      expect(run(state(table, 2), deleteRow)).toEqualProseMirrorNode(
        b.doc(b.table(b.thr(b.th()), b.tr(b.td("c"), b.td("d")))),
      );
    });

    test.each([
      [
        "before",
        addColumnBefore,
        b.doc(b.table(b.thr(b.th()), b.tr(b.td())), b.table(b.thr(b.th("a")))),
      ],
      ["after", addColumnAfter, b.doc(b.table(b.thr(b.th("a")), b.tr(b.td())))],
    ])(
      "adding a column %s in a header-only table adds a row",
      (_, command, after) => {
        expect(
          run(state(b.table(b.thr(b.th("a"))), 2), command),
        ).toEqualProseMirrorNode(after);
      },
    );
  });

  describe("Markdown", () => {
    test("round-trips every alignment", () => {
      expect(fx).toRoundTripMarkdown(
        "| a | b  |  c  |  d |\n| - | :- | :-: | -: |\n| e | f  |  g  |  h |",
        (b) => [
          b.table(
            b.thr(
              b.th("a"),
              b.th({ align: "left" }, "b"),
              b.th({ align: "center" }, "c"),
              b.th({ align: "right" }, "d"),
            ),
            b.tr(b.td("e"), b.td("f"), b.td("g"), b.td("h")),
          ),
        ],
      );
    });

    test("round-trips a table without body rows", () => {
      expect(fx).toRoundTripMarkdown("| a |\n| - |", (b) => [
        b.table(b.thr(b.th("a"))),
      ]);
    });

    test("pads short rows and cuts long ones", () => {
      const { b } = fx;
      const doc = fx.pmu.parse("a | b\n-- | -\nc\nd | e | f\n");

      expect(doc).toEqualProseMirrorNode(
        b.doc(
          b.table(
            b.thr(b.th("a"), b.th("b")),
            b.tr(b.td("c"), b.td()),
            b.tr(b.td("d"), b.td("e")),
          ),
        ),
      );
    });

    test("writes a table that isn't rectangular as it would be read", () => {
      const { b } = fx;
      const doc = b.doc(
        b.table(
          b.thr(b.th("a"), b.th("b")),
          b.tr(b.td("c")),
          b.tr(b.td("d"), b.td("e"), b.td("f")),
        ),
      );

      expect(fx.pmu.serialize(doc)).toBe(
        "| a | b |\n| - | - |\n| c |   |\n| d | e |\n",
      );
    });

    test("lines up wide characters", () => {
      expect(fx).toRoundTripMarkdown(
        "| 漢字 | é |\n| ---- | - |\n| a    | b |",
        (b) => [
          b.table(b.thr(b.th("漢字"), b.th("é")), b.tr(b.td("a"), b.td("b"))),
        ],
      );
    });

    test("resolves references in cells", () => {
      const doc = fx.pmu.parse(
        "| [a][r] | ![b][r] |\n| - | - |\n\n[r]: https://c.test\n",
      );

      expect(fx.pmu.serialize(doc)).toBe(
        "| [a](https://c.test) | ![b](https://c.test) |\n" +
          "| ------------------- | -------------------- |\n",
      );
    });

    test.each([
      [
        "inline HTML",
        '<b title="a\\|b">',
        (b: TestBuilders): BuiltNode =>
          b.html_inline({ value: '<b title="a|b">' }),
      ],
      [
        "inline HTML after a backslash",
        '<b title="a\\\\\\|b">',
        (b: TestBuilders): BuiltNode =>
          b.html_inline({ value: '<b title="a\\\\|b">' }),
      ],
      [
        "an autolink",
        "<https://a.test/b\\|c>",
        (b: TestBuilders): BuiltNode =>
          b.link({ href: "https://a.test/b|c" }, "https://a.test/b|c"),
      ],
      [
        "an autolink in bold",
        "**<https://a.test/b\\|c>**",
        (b: TestBuilders): BuiltNode =>
          b.strong(
            b.link({ href: "https://a.test/b|c" }, "https://a.test/b|c"),
          ),
      ],
      [
        "a link with a backslash",
        "[a\\\\\\|b](https://a.test/b\\\\\\|c)",
        (b: TestBuilders): BuiltNode =>
          b.link({ href: "https://a.test/b\\|c" }, "a\\|b"),
      ],
    ])("reads an escaped pipe in %s", (_, markdown, content) => {
      const { b } = fx;

      expect(
        fx.pmu.parse(`| ${markdown} |\n| - |\n| ${markdown} |\n`),
      ).toEqualProseMirrorNode(
        b.doc(b.table(b.thr(b.th(content(b))), b.tr(b.td(content(b))))),
      );
    });

    test("an escaped pipe outside a table stays in HTML", () => {
      const { b } = fx;

      expect(fx.pmu.parse('a <b title="a\\|b">')).toEqualProseMirrorNode(
        b.doc(b.p("a ", b.html_inline({ value: '<b title="a\\|b">' }))),
      );
    });

    const contents: Array<
      [string, (b: TestBuilders) => Array<BuiltNode>, string]
    > = [
      ["a pipe in text", (): Array<BuiltNode> => ["a|b"], "a\\|b"],
      [
        "a backslash and a pipe in text",
        (): Array<BuiltNode> => ["a\\|b"],
        "a\\\\\\|b",
      ],
      ["a pipe in code", (b): Array<BuiltNode> => [b.code("a|b")], "`a\\|b`"],
      [
        "two backslashes before a pipe in code",
        (b): Array<BuiltNode> => [b.code("a\\\\|b")],
        "`a\\\\\\|b`",
      ],
      ["a leading space", (): Array<BuiltNode> => [" a"], "&#x20;a"],
      ["a trailing space", (): Array<BuiltNode> => ["a  "], "a &#x20;"],
      ["a tab at each end", (): Array<BuiltNode> => ["\ta\t"], "&#x9;a&#x9;"],
      [
        "a backslash and a trailing space",
        (): Array<BuiltNode> => ["C:\\ "],
        "C:\\\\&#x20;",
      ],
      [
        "two backslashes and a trailing tab",
        (): Array<BuiltNode> => ["a\\\\\t"],
        "a\\\\\\\\&#x9;",
      ],
      [
        "a backslash and two trailing spaces",
        (): Array<BuiltNode> => ["a\\  "],
        "a\\ &#x20;",
      ],
      ["a space", (): Array<BuiltNode> => [" "], "&#x20;"],
      ["spaces", (): Array<BuiltNode> => ["   "], "&#x20; &#x20;"],
      [
        "a trailing space after code",
        (b): Array<BuiltNode> => [b.code("a"), " "],
        "`a`&#x20;",
      ],
      [
        "a trailing space in bold",
        (b): Array<BuiltNode> => [b.strong("a ")],
        "**a&#x20;**",
      ],
      ["a dash", (): Array<BuiltNode> => ["-"], "-"],
      ["a delimiter", (): Array<BuiltNode> => [":-:"], ":-:"],
      [
        "a tag",
        (b): Array<BuiltNode> => [b.html_inline({ value: "<br>" }), "a"],
        "<br>a",
      ],
      [
        "a link with a pipe",
        (b): Array<BuiltNode> => [b.link({ href: "https://a.test/b|c" }, "d")],
        "[d](https://a.test/b\\|c)",
      ],
      [
        "a link to its text with a pipe",
        (b): Array<BuiltNode> => [
          b.link({ href: "https://a.test/b|c" }, "https://a.test/b|c"),
        ],
        "[https://a.test/b\\|c](https://a.test/b\\|c)",
      ],
      [
        "an e-mail link with a pipe",
        (b): Array<BuiltNode> => [
          b.link({ href: "mailto:a|b@c.test" }, "a|b@c.test"),
        ],
        "[a\\|b@c.test](mailto:a\\|b@c.test)",
      ],
      [
        "a link to its text",
        (b): Array<BuiltNode> => [
          b.link({ href: "https://a.test" }, "https://a.test"),
        ],
        "<https://a.test>",
      ],
      [
        "an image with a pipe",
        (b): Array<BuiltNode> => [
          b.img({ alt: "a|b", src: "c|d.png", title: "e|f" }),
        ],
        '![a\\|b](c\\|d.png "e\\|f")',
      ],
      ["emoji", (): Array<BuiltNode> => ["👩‍👩‍👧"], "👩‍👩‍👧"],
    ];

    test.each(contents)(
      "round-trips a cell with %s",
      (_, content, markdown) => {
        const { b } = fx;
        const doc = b.doc(
          b.table(
            b.thr(b.th("x"), b.th("y")),
            b.tr(b.td(...content(b)), b.td()),
          ),
        );
        const serialized = fx.pmu.serialize(doc);

        expect(
          serialized
            .split("\n")[2]
            .split(/(?<!\\)\|/u)[1]
            .trim(),
        ).toBe(markdown);
        expect(fx.pmu.parse(serialized)).toEqualProseMirrorNode(doc);
      },
    );

    test.each([
      [
        "one backslash before a pipe in code",
        "code",
        "a\\|b",
        "a\\\\\\|b",
        "a\\|b",
      ],
      [
        "three backslashes before a pipe in code",
        "code",
        "a\\\\\\|b",
        "a\\\\\\\\\\\\\\|b",
        "a\\\\\\|b",
      ],
      ["a line ending in code", "code", "a\nb", "`a b`", "a b"],
      ["a line ending in text", "td", "a\nb", "a&#xA;b", "a b"],
      [
        "inline HTML with a pipe",
        "html",
        '<b title="a|b">',
        '<b title="a&#124;b">',
        '<b title="a&#124;b">',
      ],
      [
        "inline HTML with a line ending",
        "html",
        '<b  \n  title="a">',
        '<b title="a">',
        '<b title="a">',
      ],
    ] as const)("writes %s readably", (_, kind, value, markdown, read) => {
      const { b } = fx;
      const content = {
        code: (): BuiltNode => b.code(value),
        html: (): BuiltNode => b.html_inline({ value }),
        td: (): BuiltNode => value,
      }[kind]();
      const serialized = fx.pmu.serialize(b.doc(b.table(b.thr(b.th(content)))));

      expect(serialized.split("\n")[0]).toBe(`| ${markdown} |`);
      expect(
        fx.pmu
          .parse(serialized)
          .textBetween(0, fx.pmu.parse(serialized).content.size),
      ).toBe(read);
    });

    test("leaves text, code, HTML and links outside tables as they are", () => {
      expect(fx).toRoundTripMarkdown(
        'a `b\\|c` <b title="|">d <https://a.test/b%7Cc>',
        (b) => [
          b.p(
            "a ",
            b.code("b\\|c"),
            " ",
            b.html_inline({ value: '<b title="|">' }),
            "d ",
            b.link({ href: "https://a.test/b%7Cc" }, "https://a.test/b%7Cc"),
          ),
        ],
      );
    });
  });

  describe("input rule", () => {
    test("`Enter` after `| a | b |` creates a table", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("x"), b.p("| a | ", b.strong("b"), " |<cursor>")],
        "cursor",
        "{Enter}c",
        (b) => [
          b.p("x"),
          b.table(
            b.thr(b.th("a"), b.th(b.strong("b"))),
            b.tr(b.td("c"), b.td()),
          ),
          b.p(),
        ],
        "x\n\n| a | **b** |\n| - | ----- |\n| c |       |",
      );
    });

    test("surrounding whitespace is left out", () => {
      expect(fx).toTransformInput(
        (b) => [
          b.p("x"),
          b.p("  |a|  b  | ", b.img({ src: "i.png" }), " |  <cursor>"),
        ],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(
            b.thr(b.th("a"), b.th("b"), b.th(b.img({ src: "i.png" }))),
            b.tr(b.td("<cursor>"), b.td(), b.td()),
          ),
          b.p(),
        ],
        "x\n\n| a | b | ![](i.png) |\n| - | - | ---------- |\n|   |   |            |",
      );
    });

    test("`||` creates a table with one empty cell", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("x"), b.p("||<cursor>"), b.p("y")],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(b.thr(b.th()), b.tr(b.td("<cursor>"))),
          b.p("y"),
        ],
        "x\n\n|   |\n| - |\n|   |\n\ny",
      );
    });

    test("pipes in inline code don't split cells", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("x"), b.p("| ", b.code("a | b"), " | c |<cursor>")],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(
            b.thr(b.th(b.code("a | b")), b.th("c")),
            b.tr(b.td("<cursor>"), b.td()),
          ),
          b.p(),
        ],
        "x\n\n| `a \\| b` | c |\n| -------- | - |\n|          |   |",
      );
    });

    test.each([
      [
        "an escaped pipe",
        (b: TestBuilders): BuiltNode => b.p("| a \\| b | c |<cursor>"),
        (b: TestBuilders): Array<BuiltNode> => [b.th("a | b"), b.th("c")],
        "| a \\| b | c |\n| ------ | - |\n|        |   |",
      ],
      [
        "several escaped pipes",
        (b: TestBuilders): BuiltNode => b.p("| \\|\\| | b\\| |<cursor>"),
        (b: TestBuilders): Array<BuiltNode> => [b.th("||"), b.th("b|")],
        "| \\|\\| | b\\| |\n| ---- | --- |\n|      |     |",
      ],
      [
        "an escaped pipe in a mark",
        (b: TestBuilders): BuiltNode =>
          b.p("| ", b.strong("a \\| b"), " | c |<cursor>"),
        (b: TestBuilders): Array<BuiltNode> => [
          b.th(b.strong("a | b")),
          b.th("c"),
        ],
        "| **a \\| b** | c |\n| ---------- | - |\n|            |   |",
      ],
    ])("%s doesn't split cells", (_, before, cells, markdown) => {
      expect(fx).toTransformInput(
        (b) => [b.p("x"), before(b)],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(b.thr(...cells(b)), b.tr(b.td("<cursor>"), b.td())),
          b.p(),
        ],
        `x\n\n${markdown}`,
      );
    });

    test("a pipe after an escaped backslash splits cells", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("x"), b.p("| a \\\\| b |<cursor>")],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(
            b.thr(b.th("a \\\\"), b.th("b")),
            b.tr(b.td("<cursor>"), b.td()),
          ),
          b.p(),
        ],
        "x\n\n| a \\\\\\ | b |\n| ----- | - |\n|       |   |",
      );
    });

    test("whitespace in inline code at a cell's edges is kept", () => {
      expect(fx).toTransformInput(
        (b) => [
          b.p("x"),
          b.p("| ", b.code(" a "), " | ", b.code(" "), " |<cursor>"),
        ],
        "cursor",
        "{Enter}",
        (b) => [
          b.p("x"),
          b.table(
            b.thr(b.th(b.code(" a ")), b.th(b.code(" "))),
            b.tr(b.td("<cursor>"), b.td()),
          ),
          b.p(),
        ],
        "x\n\n| `  a  ` | ` ` |\n| ------- | --- |\n|         |     |",
      );
    });

    test.each([
      [
        "no leading pipe",
        (b: TestBuilders): Array<BuiltNode> => [b.p("a | b |<cursor>")],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("a | b |"),
          b.p("<cursor>"),
        ],
        "a | b |",
      ],
      [
        "no trailing pipe",
        (b: TestBuilders): Array<BuiltNode> => [b.p("| a | b<cursor>")],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a | b"),
          b.p("<cursor>"),
        ],
        "\\| a | b",
      ],
      [
        "a single pipe",
        (b: TestBuilders): Array<BuiltNode> => [b.p("|<cursor>")],
        (b: TestBuilders): Array<BuiltNode> => [b.p("|"), b.p("<cursor>")],
        "|",
      ],
      [
        "a leading pipe in inline code",
        (b: TestBuilders): Array<BuiltNode> => [
          b.p(b.code("|"), " a |<cursor>"),
        ],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p(b.code("|"), " a |"),
          b.p("<cursor>"),
        ],
        "`|` a |",
      ],
      [
        "a trailing pipe in inline code",
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a ", b.code("|"), "<cursor>"),
        ],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a ", b.code("|")),
          b.p("<cursor>"),
        ],
        "\\| a `|`",
      ],
      [
        "an escaped trailing pipe",
        (b: TestBuilders): Array<BuiltNode> => [b.p("| a | b \\|<cursor>")],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a | b \\|"),
          b.p("<cursor>"),
        ],
        "\\| a | b \\\\|",
      ],
      [
        "a hard break",
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a |", b.br(), "| b |<cursor>"),
        ],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a |", b.br(), "| b |"),
          b.p("<cursor>"),
        ],
        "\\| a |\\\n\\| b |",
      ],
      [
        "inline code before the first pipe",
        (b: TestBuilders): Array<BuiltNode> => [
          b.p(b.code(" "), " | a |<cursor>"),
        ],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p(b.code(" "), " | a |"),
          b.p("<cursor>"),
        ],
        "` ` | a |",
      ],
      [
        "inline code after the last pipe",
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a | ", b.code(" "), "<cursor>"),
        ],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a | ", b.code(" ")),
          b.p("<cursor>"),
        ],
        "\\| a | ` `",
      ],
      [
        "the caret mid-line",
        (b: TestBuilders): Array<BuiltNode> => [b.p("| a <cursor>| b |")],
        (b: TestBuilders): Array<BuiltNode> => [
          b.p("| a "),
          b.p("<cursor>| b |"),
        ],
        "\\| a&#x20;\n\n\\| b |",
      ],
    ])("`Enter` with %s splits the paragraph", (_, before, after, markdown) => {
      expect(fx).toTransformInput(before, "cursor", "{Enter}", after, markdown);
    });

    test("a line break as text input creates a table", () => {
      expect(fx).toTransformTextInput(
        (b) => [b.p("x"), b.p("| a |<cursor>")],
        "cursor",
        "\n",
        (b) => [
          b.p("x"),
          b.table(b.thr(b.th("a")), b.tr(b.td("<cursor>"))),
          b.p(),
        ],
        "x\n\n| a |\n| - |\n|   |",
      );
    });

    test("text input ending in a line break is left to ProseMirror", () => {
      const source = fx.b.doc(fx.b.p("x"), fx.b.p("| a |"));
      const editor = renderProseMirror(source, {
        editorProps: { plugins: fx.pmu.plugins() },
      });
      editor.setSelection("end");
      const { from, to } = editor.state.selection;

      expect(
        handleTextInput(editor, fx.pmu.inputRulesPlugin(), from, to, " b |\n"),
      ).toBe(false);
      expect(editor.doc).toEqualProseMirrorNode(source);
    });

    test.each([
      ["end", [fx.b.p("x"), fx.b.p("| a |")], 9],
      ["start", [fx.b.p("| a |"), fx.b.p("x")], 6],
    ])("a table at the document's %s can be undone", (_, blocks, caret) => {
      const source = fx.b.doc(...blocks);
      const editor = renderProseMirror(source, {
        editorProps: { plugins: fx.pmu.plugins() },
      });
      editor.setSelection(TextSelection.create(source, caret));
      editor.type("{Enter}");

      expect(editor.doc.child(1).type.name).toBe("table");
      expect(editor.command(undoInputRule)).toBe(true);
      expect(editor.doc).toEqualProseMirrorNode(source);
    });

    test("`Enter` after `| a |` in a list item creates a table in it", () => {
      expect(fx).toTransformInput(
        (b) => [b.ul(b.li(b.p("| a |<cursor>")))],
        "cursor",
        "{Enter}",
        (b) => [
          b.p(),
          b.ul(b.li(b.table(b.thr(b.th("a")), b.tr(b.td("<cursor>"))))),
          b.p(),
        ],
        "* | a |\n  | - |\n  |   |",
      );
    });

    test("`Enter` after `| a |` in a cell moves to the cell below", () => {
      expect(fx).toTransformInput(
        (b) => [
          b.p("x"),
          b.table(b.thr(b.th("| a |<cursor>")), b.tr(b.td())),
          b.p(),
        ],
        "cursor",
        "{Enter}b",
        (b) => [
          b.p("x"),
          b.table(b.thr(b.th("| a |")), b.tr(b.td("b"))),
          b.p(),
        ],
        "x\n\n| \\| a \\| |\n| ------- |\n| b       |",
      );
    });
  });

  describe("DOM", () => {
    const html =
      '<table class="prosemirror-remark-table"><tbody>' +
      '<tr><th align="center">a</th><th>b</th></tr>' +
      "<tr><td>c</td><td>d</td></tr></tbody></table>";
    const table = (b: TestBuilders): BuiltNode =>
      b.table(
        b.thr(b.th({ align: "center" }, "a"), b.th("b")),
        b.tr(b.td("c"), b.td("d")),
      );

    test("renders DOM", () => {
      expect(fx).toRenderDOM((b) => [table(b)], html);
    });

    test("parses its own DOM", () => {
      expect(fx).toParseDOM(html, (b) => [table(b)]);
    });

    test("parses its own DOM in an iframe", () => {
      expect(fx).toParseDOMInIframe(html, (b) => [table(b)]);
    });

    const cases: Array<[string, string, (b: TestBuilders) => BuiltNode]> = [
      [
        "a `thead` after the body",
        "<tbody><tr><td>b</td></tr></tbody><thead><tr><th>a</th></tr></thead>",
        (b): BuiltNode => b.table(b.thr(b.th("a")), b.tr(b.td("b"))),
      ],
      [
        "`td` in the header and `th` in the body",
        '<tr><td style="text-align: right">a</td></tr><tr><th align="left">b</th></tr>',
        (b): BuiltNode =>
          b.table(b.thr(b.th({ align: "right" }, "a")), b.tr(b.td("b"))),
      ],
      [
        "an alignment Markdown doesn't have",
        '<tr><th align="justify">a</th></tr>',
        (b): BuiltNode => b.table(b.thr(b.th("a"))),
      ],
      [
        "invalid spans",
        '<tr><th colspan="0">a</th><th colspan="abc">b</th></tr>',
        (b): BuiltNode => b.table(b.thr(b.th("a"), b.th("b"))),
      ],
      [
        "spans in every row",
        '<tr><th>a</th><th colspan="2">b</th></tr><tr><td colspan="2">c</td><td>d</td></tr>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a"), b.th("b"), b.th()),
            b.tr(b.td("c"), b.td(), b.td("d")),
          ),
      ],
      [
        "a `rowspan`",
        '<tr><th rowspan="2">a</th><th>b</th></tr><tr><td>c</td></tr>',
        (b): BuiltNode =>
          b.table(b.thr(b.th("a"), b.th("b")), b.tr(b.td(), b.td("c"))),
      ],
      [
        "a cell spanning rows and columns",
        '<tr><th>a</th><th>b</th><th>c</th></tr><tr><td rowspan="2" colspan="2">d</td><td>e</td></tr><tr><td>f</td></tr>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a"), b.th("b"), b.th("c")),
            b.tr(b.td("d"), b.td(), b.td("e")),
            b.tr(b.td(), b.td(), b.td("f")),
          ),
      ],
      [
        "a `rowspan` between other cells and over a row without any",
        '<tr><th>a</th><th>b</th></tr><tr><td>c</td><td rowspan="3">d</td></tr><tr></tr><tr><td>e</td></tr><tr><td>f</td><td>g</td></tr>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a"), b.th("b")),
            b.tr(b.td("c"), b.td("d")),
            b.tr(b.td("e"), b.td()),
            b.tr(b.td("f"), b.td("g")),
          ),
      ],
      [
        "a `rowspan` only to the end of its section",
        '<thead><tr><th rowspan="5">a</th><th>b</th></tr></thead><tbody><tr><td rowspan="0">c</td><td>d</td></tr><tr><td>e</td></tr></tbody>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a"), b.th("b")),
            b.tr(b.td("c"), b.td("d")),
            b.tr(b.td(), b.td("e")),
          ),
      ],
      [
        "alignment from paragraphs in the header",
        '<tr><td><p align="center">a</p></td><td><p style="text-align:right">b</p><p>c</p></td></tr>',
        (b): BuiltNode =>
          b.table(b.thr(b.th({ align: "center" }, "a"), b.th("b c"))),
      ],
      [
        "alignment that all cells of a column with content have",
        '<tr><td>a</td><td>b</td><td align="left">c</td></tr><tr><td align="right">1</td><td align="right">2</td><td align="right">3</td></tr><tr><td></td><td>x</td><td align="right">4</td></tr>',
        (b): BuiltNode =>
          b.table(
            b.thr(
              b.th({ align: "right" }, "a"),
              b.th("b"),
              b.th({ align: "left" }, "c"),
            ),
            b.tr(b.td("1"), b.td("2"), b.td("3")),
            b.tr(b.td(), b.td("x"), b.td("4")),
          ),
      ],
      [
        "header cells without bold when all of their text is bold",
        "<tr><td><b>a</b> <b><i>b</i></b></td><td><b>c</b> d</td></tr><tr><td><b>e</b></td><td>f</td></tr>",
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a ", b.em("b")), b.th(b.strong("c"), " d")),
            b.tr(b.td(b.strong("e")), b.td("f")),
          ),
      ],
      [
        "a nested table's bold first row as it is",
        "<tr><td>a<table><tr><td><b>b</b></td><td>c</td></tr></table></td><td>d</td></tr>",
        (b): BuiltNode =>
          b.table(b.thr(b.th("a ", b.strong("b"), " c"), b.th("d"))),
      ],
      [
        "a ragged table",
        "<tr><th>a</th></tr><tr><td>b</td><td>c</td></tr>",
        (b): BuiltNode =>
          b.table(b.thr(b.th("a"), b.th()), b.tr(b.td("b"), b.td("c"))),
      ],
      [
        "a nested table",
        "<tr><th>a<table><tr><td>b</td><td>c</td></tr></table></th></tr>",
        (b): BuiltNode => b.table(b.thr(b.th("a b c"))),
      ],
      [
        "blocks and breaks in a cell",
        "<tr><th><p>a<br>b</p><ul><li><p><b>c</b></p></li></ul></th></tr>",
        (b): BuiltNode => b.table(b.thr(b.th("a b ", b.strong("c")))),
      ],
      [
        "rows without cells",
        "<tr></tr><tr><th>a</th></tr>",
        (b): BuiltNode => b.table(b.thr(b.th("a"))),
      ],
    ];

    test.each(cases)("parses %s", (_, rows, target) => {
      expect(fx).toParseDOM(`<table>${rows}</table>`, (b) => [target(b)]);
    });

    test("a span grows a row to at most 100 columns", () => {
      expect(fx).toParseDOM(
        '<table><tr><th colspan="1000">a</th><th colspan="2">b</th></tr></table>',
        (b) => [
          b.table(
            b.thr(
              b.th("a"),
              ...Array.from({ length: 99 }, () => b.th()),
              b.th("b"),
            ),
          ),
        ],
      );
    });

    test("a table keeps more than 100 columns of cells", () => {
      expect(fx).toParseDOM(
        `<table><tr>${"<th>a</th>".repeat(150)}</tr></table>`,
        (b) => [
          b.table(b.thr(...Array.from({ length: 150 }, () => b.th("a")))),
        ],
      );
    });

    test.each<[string, string, (b: TestBuilders) => Array<BuiltNode>]>([
      [
        "a caption is put before the table",
        "<caption> <p>a</p><p><b>b</b></p> </caption>",
        (b): Array<BuiltNode> => [b.p("a ", b.strong("b"))],
      ],
      [
        "an empty caption is left out",
        "<caption> </caption>",
        (): Array<BuiltNode> => [],
      ],
    ])("%s", (_, caption, before) => {
      expect(fx).toParseDOM(
        `<p>x</p><table>${caption}<tr><th>c</th></tr></table><p>y</p>`,
        (b) => [b.p("x"), ...before(b), b.table(b.thr(b.th("c"))), b.p("y")],
      );
    });

    test("a nested table's caption stays in the cell", () => {
      expect(fx).toParseDOM(
        "<table><tr><th>a<table><caption>b</caption><tr><td>c</td></tr></table></th></tr></table>",
        (b) => [b.table(b.thr(b.th("a b c")))],
      );
    });

    test("the pasted content is searched for ProseMirror's clipboard data once", () => {
      const root = document.createElement("div");
      root.innerHTML = `<table>${"<tr><td>a</td><td>b</td></tr>".repeat(20)}</table>`;
      const search = vi.spyOn(root, "querySelector");
      const doc = DOMParser.fromSchema(fx.pmu.schema()).parse(root);

      expect(doc.child(0).childCount).toBe(20);
      expect(search).toHaveBeenCalledTimes(1);
    });

    test.each<[string, string, (b: TestBuilders) => BuiltNode]>([
      [
        "a cell's style",
        '<table><tr><td style="font-weight:bold">a</td><td style="font-style:italic">b</td></tr><tr><td style="font-weight:700"><p>c</p>d</td><td>e</td></tr></table>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th("a"), b.th(b.em("b"))),
            b.tr(b.td(b.strong("c"), " ", b.strong("d")), b.td("e")),
          ),
      ],
      [
        "a row's and the table's style",
        '<table style="font-style:italic"><tr style="font-weight:bold"><td>a</td></tr><tr><td>b</td></tr></table>',
        (b): BuiltNode =>
          b.table(b.thr(b.th(b.em("a"))), b.tr(b.td(b.em("b")))),
      ],
      [
        "marks around the table",
        '<a href="https://example.com"><div style="font-style:italic"><strong><table><tr><td></td></tr><tr><td>a</td></tr></table></strong></div></a>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th()),
            b.tr(
              b.td(
                b.link(
                  { href: "https://example.com", title: null },
                  b.em(b.strong("a")),
                ),
              ),
            ),
          ),
      ],
      [
        "a `th`'s style, except for bold",
        '<table><tr><th style="font-weight:600;font-style:italic">a <b>b</b></th></tr></table>',
        (b): BuiltNode => b.table(b.thr(b.th(b.em("a "), b.em(b.strong("b"))))),
      ],
      [
        "no bold from around a table copied from Google Docs",
        '<b style="font-weight:normal;" id="docs-internal-guid-0"><div><table><tr><td><p><span style="font-weight:700">a</span><span style="font-weight:400"> b</span></p></td></tr><tr><td><p><span style="font-weight:400">c </span><span style="font-weight:700">d</span></p></td></tr></table></div></b>',
        (b): BuiltNode =>
          b.table(
            b.thr(b.th(b.strong("a"), " b")),
            b.tr(b.td("c ", b.strong("d"))),
          ),
      ],
      [
        "no marks from around the table that their style turns off",
        '<b><i><table><tr><td></td></tr><tr><td style="font-weight:normal;font-style:normal">a</td></tr></table></i></b>',
        (b): BuiltNode => b.table(b.thr(b.th()), b.tr(b.td("a"))),
      ],
      [
        "no whitespace from a style",
        '<table style="white-space:pre"><tr><th style="white-space:pre"> a  b </th></tr></table>',
        (b): BuiltNode => b.table(b.thr(b.th("a b"))),
      ],
    ])("cells keep %s", (_, source, expected) => {
      expect(fx).toParseDOM(source, (b) => [expected(b)]);
    });

    test("a caption keeps its style", () => {
      expect(fx).toParseDOM(
        '<table><caption style="font-style:italic">a</caption><tr><th>b</th></tr></table>',
        (b) => [b.p(b.em("a")), b.table(b.thr(b.th("b")))],
      );
    });

    test.each<[string, string, (b: TestBuilders) => Array<BuiltNode>]>([
      [
        "a cell copied from a spreadsheet",
        '<table border="0">\n <tr height="20">\n  <td height="20">a <i>b</i></td>\n </tr>\n</table>',
        (b): Array<BuiltNode> => [b.p("a ", b.em("b"))],
      ],
      [
        "a merged cell",
        '<table><tr><td colspan="2" rowspan="2">a</td></tr><tr></tr></table>',
        (b): Array<BuiltNode> => [b.p("a")],
      ],
      [
        "a page's layout",
        "<table><tr><td><p>a</p><p>b</p><table><tr><td>c</td><td>d</td></tr></table></td></tr></table>",
        (b): Array<BuiltNode> => [
          b.p("a"),
          b.p("b"),
          b.table(b.thr(b.th("c"), b.th("d"))),
        ],
      ],
      [
        "a header cell, which stays a table",
        "<table><tr><th>a</th></tr></table>",
        (b): Array<BuiltNode> => [b.table(b.thr(b.th("a")))],
      ],
      [
        "a cell with a caption, which stays a table",
        "<table><caption>a</caption><tr><td>b</td></tr></table>",
        (b): Array<BuiltNode> => [b.p("a"), b.table(b.thr(b.th("b")))],
      ],
    ])("parses a table with only %s", (_, source, expected) => {
      expect(fx).toParseDOM(source, expected);
    });

    test("a table without cells is left out", () => {
      expect(fx).toParseDOM("<p>a</p><table><tr></tr></table>", (b) => [
        b.p("a"),
      ]);
    });
  });
});
