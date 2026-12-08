import { toggleMark } from "prosemirror-commands";
import { describe, expect, test } from "vitest";

import { BlockquoteExtension } from "../../src/syntax-extensions/BlockquoteExtension";
import { BoldExtension } from "../../src/syntax-extensions/BoldExtension";
import { BreakExtension } from "../../src/syntax-extensions/BreakExtension";
import { HeadingExtension } from "../../src/syntax-extensions/HeadingExtension";
import { HTMLInlineExtension } from "../../src/syntax-extensions/HTMLInlineExtension";
import { ImageExtension } from "../../src/syntax-extensions/ImageExtension";
import { InlineCodeExtension } from "../../src/syntax-extensions/InlineCodeExtension";
import { UnorderedListExtension } from "../../src/syntax-extensions/UnorderedListExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

describe("HeadingExtension", () => {
  const fx = createExtensionFixture(new HeadingExtension());
  const fxInContainers = createExtensionFixture(new HeadingExtension(), [
    new BlockquoteExtension(),
    new UnorderedListExtension(),
  ]);
  const fxWithInlineCode = createExtensionFixture(new HeadingExtension(), [
    new InlineCodeExtension(),
  ]);
  const fxWithInlineNodes = createExtensionFixture(new HeadingExtension(), [
    new BoldExtension(),
    new BreakExtension(),
    new HTMLInlineExtension(),
    new ImageExtension(),
    new InlineCodeExtension(),
  ]);

  test("handles the `heading` unist node", () => {
    expect(fx).toHandleUnistNode("heading");
  });

  test("provides the `heading` ProseMirror node", () => {
    expect(fx).toProvideNode("heading");
  });

  describe("matches unist nodes", () => {
    test.each([[1], [3], [6]])("matches `heading` depth %i", (depth) => {
      expect(fx).toMatchUnistNode({ children: [], depth, type: "heading" });
    });

    test("matches a `heading` with children", () => {
      expect(fx).toMatchUnistNode({
        children: [{ type: "text", value: "Hello World!" }],
        depth: 3,
        type: "heading",
      });
    });

    test("does not match other nodes", () => {
      expect(fx).not.toMatchUnistNode({ type: "other" });
    });
  });

  describe("converts unist -> ProseMirror", () => {
    test.each([[1], [3], [6]])("depth %i", (depth) => {
      expect(fx).toConvertUnistNode(
        {
          children: [{ type: "text", value: "Hello World!" }],
          depth,
          type: "heading",
        },
        (b) => [b.heading({ level: depth }, "Hello World!")],
      );
    });

    test("with an image", () => {
      expect(fxWithInlineNodes).toConvertUnistNode(
        {
          children: [
            { type: "text", value: "a " },
            { type: "image", url: "https://example.test" },
            { type: "text", value: " b" },
          ],
          depth: 1,
          type: "heading",
        },
        (b) => [
          b.heading(
            { level: 1 },
            "a ",
            b.img({ src: "https://example.test" }),
            " b",
          ),
        ],
      );
    });

    test("with a hard break", () => {
      expect(fxWithInlineNodes).toConvertUnistNode(
        {
          children: [
            { type: "text", value: "a" },
            { type: "break" },
            { type: "text", value: "b" },
          ],
          depth: 2,
          type: "heading",
        },
        (b) => [b.heading({ level: 2 }, "a", b.br(), "b")],
      );
    });
  });

  describe("matches ProseMirror nodes", () => {
    test.each([[1], [3], [6]])("matches `heading` level %i", (level) => {
      expect(fx).toMatchProseMirrorNode((b) => b.heading({ level }));
    });

    test("matches a `heading` with content", () => {
      expect(fx).toMatchProseMirrorNode((b) =>
        b.heading({ level: 3 }, "Hello World!"),
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("empty heading", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.heading({ level: 4 }),
        [{ children: [], depth: 4, type: "heading" }],
      );
    });

    test.each([[1], [3], [6]])("depth %i with content", (depth) => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.heading({ level: depth }, "Hello World!"),
        [
          {
            children: [{ type: "text", value: "Hello World!" }],
            depth,
            type: "heading",
          },
        ],
      );
    });
  });

  describe("keymap `#` increases the level", () => {
    test.each([
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ])("level %i -> %i", (from, to) => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: from }, "Hello")],
        "start",
        "#",
        (b) => [b.heading({ level: to }, "Hello")],
        `${"#".repeat(to)} Hello`,
      );
    });

    test("level 6 is capped and inserts a literal `#`", () => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: 6 }, "Hello")],
        "start",
        "#",
        (b) => [b.heading({ level: 6 }, "#Hello")],
        "###### #Hello",
      );
    });
  });

  describe("keymap `Shift-Tab` decreases the level", () => {
    test("level 2 -> 1", () => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: 2 }, "Hello")],
        "start",
        "{Shift-Tab}",
        (b) => [b.heading({ level: 1 }, "Hello")],
        "# Hello",
      );
    });

    test("level 1 -> paragraph", () => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: 1 }, "Hello")],
        "start",
        "{Shift-Tab}",
        (b) => [b.p("Hello")],
        "Hello",
      );
    });
  });

  describe("reports keymap applicability", () => {
    test("Shift-Tab applies inside a heading", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "<cursor>Hello")],
        "cursor",
        "Shift-Tab",
        true,
      );
    });

    test("# applies at the start of a heading", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "<cursor>Hello")],
        "cursor",
        "#",
        true,
      );
    });

    test("# does not apply in the middle of a heading", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "He<cursor>llo")],
        "cursor",
        "#",
        false,
      );
    });

    test("Backspace applies at the start of a heading", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "<cursor>Hello")],
        "cursor",
        "Backspace",
        true,
      );
    });

    test("Backspace does not apply in the middle of a heading", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "He<cursor>llo")],
        "cursor",
        "Backspace",
        false,
      );
    });

    test("# does not apply across a selection", () => {
      expect(fx).toReportKeymapApplicability(
        (b) => [b.heading({ level: 2 }, "H<from>el<to>lo")],
        { anchor: "from", head: "to" },
        "#",
        false,
      );
    });
  });

  describe("hard breaks", () => {
    test("`Mod-Enter` at the end of a level 1 heading is left out", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.heading({ level: 1 }, "a<cursor>")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.heading({ level: 1 }, "a", b.br())],
        "# a",
      );
    });

    test("a heading with only a hard break is empty", () => {
      expect(fxWithInlineNodes).toConvertProseMirrorNode(
        (b) => b.heading({ level: 2 }, b.br()),
        [{ children: [], depth: 2, type: "heading" }],
      );
    });

    test("a hard break at the end of a mark at the end is left out", () => {
      expect(fxWithInlineNodes).toTransformCommand(
        (b) => [b.heading({ level: 2 }, "<from>a", b.br(), "<to>")],
        { anchor: "from", head: "to" },
        toggleMark(fxWithInlineNodes.schema.marks["strong"]),
        (b) => [b.heading({ level: 2 }, b.strong("a", b.br()))],
        "## **a**",
      );
    });

    test("a hard break that is all a mark covers is written without it", () => {
      expect(fxWithInlineNodes).toTransformCommand(
        (b) => [b.heading({ level: 1 }, "x<from>", b.br(), "<to>b")],
        { anchor: "from", head: "to" },
        toggleMark(fxWithInlineNodes.schema.marks["strong"]),
        (b) => [b.heading({ level: 1 }, "x", b.strong(b.br()), "b")],
        "x\\\nb\n=",
      );
    });

    test("`Mod-Enter` in a level 2 heading makes it setext", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.heading({ level: 2 }, "a<cursor>b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.heading({ level: 2 }, "a", b.br(), "b")],
        "a\\\nb\n-",
      );
    });

    test("`Mod-Enter` in a level 3 heading becomes a space", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.heading({ level: 3 }, "a<cursor>b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.heading({ level: 3 }, "a", b.br(), "b")],
        "### a b",
      );
    });
  });

  describe("inline HTML over several lines", () => {
    test("is kept in a level 2 heading", () => {
      expect(fxWithInlineNodes).toConvertProseMirrorNode(
        (b) =>
          b.heading(
            { level: 2 },
            "a ",
            b.html_inline({ value: '<a\nhref="x">' }),
          ),
        [
          {
            children: [
              { type: "text", value: "a " },
              { type: "html", value: '<a\nhref="x">' },
            ],
            depth: 2,
            type: "heading",
          },
        ],
      );
    });

    test.each([[3], [6]])(
      "is put on one line in a level %i heading",
      (level) => {
        expect(fxWithInlineNodes).toConvertProseMirrorNode(
          (b) =>
            b.heading(
              { level },
              b.strong(b.html_inline({ value: '<a\r\nhref="x">' }), "b"),
            ),
          [
            {
              children: [
                {
                  children: [
                    { type: "html", value: '<a href="x">' },
                    { type: "text", value: "b" },
                  ],
                  type: "strong",
                },
              ],
              depth: level,
              type: "heading",
            },
          ],
        );
      },
    );
  });

  describe("starting with inline HTML", () => {
    test("a hard break becomes a space in a level 1 heading", () => {
      expect(fxWithInlineNodes).toConvertProseMirrorNode(
        (b) =>
          b.heading(
            { level: 1 },
            b.html_inline({ value: "<div>" }),
            "a",
            b.br(),
            "b",
          ),
        [
          {
            children: [
              { type: "html", value: "<div>" },
              { type: "text", value: "a" },
              { type: "text", value: " " },
              { type: "text", value: "b" },
            ],
            depth: 1,
            type: "heading",
          },
        ],
      );
    });

    test("is put on one line in a level 2 heading", () => {
      expect(fxWithInlineNodes).toConvertProseMirrorNode(
        (b) =>
          b.heading(
            { level: 2 },
            b.html_inline({ value: '<div\nclass="x">' }),
            "a",
          ),
        [
          {
            children: [
              { type: "html", value: '<div class="x">' },
              { type: "text", value: "a" },
            ],
            depth: 2,
            type: "heading",
          },
        ],
      );
    });
  });

  test("inline code over several lines is put on one line in a level 3 heading", () => {
    expect(fxWithInlineNodes).toConvertProseMirrorNode(
      (b) => b.heading({ level: 3 }, b.code("a\nb")),
      [
        {
          children: [{ type: "inlineCode", value: "a b" }],
          depth: 3,
          type: "heading",
        },
      ],
    );
  });

  describe("input rules", () => {
    test("keeps an image in the paragraph", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.p("<cursor>a ", b.img({ src: "https://example.test" }))],
        "cursor",
        "# ",
        (b) => [
          b.heading({ level: 1 }, "a ", b.img({ src: "https://example.test" })),
        ],
        "# a ![](https://example.test)",
      );
    });

    test.each([[1], [2], [3], [4], [5], [6]])("level %i from `#`", (level) => {
      const hashes = "#".repeat(level);

      expect(fx).toTransformBlockInput(
        `${hashes} Hello World!`,
        (b) => [b.heading({ level }, "Hello World!")],
        `${hashes} Hello World!`,
      );
    });

    test.each([[" "], ["  "], ["   "]])(
      "level 1 tolerating %j leading spaces",
      (prefix) => {
        expect(fx).toTransformBlockInput(
          `${prefix}# Hello World!`,
          (b) => [b.heading({ level: 1 }, "Hello World!")],
          "# Hello World!",
        );
      },
    );

    test("`#` followed by `Enter` gives an empty heading", () => {
      expect(fx).toTransformBlockInput(
        "#{Enter}a",
        (b) => [b.heading({ level: 1 }), b.p("a")],
        "#\n\na",
      );
    });

    test("`#` followed by `Enter` in a blockquote stays in it", () => {
      expect(fxInContainers).toTransformInput(
        (b) => [b.blockquote(b.p("#<cursor>"))],
        "cursor",
        "{Enter}a",
        (b) => [b.blockquote(b.heading({ level: 1 }), b.p("a"))],
        "> #\n>\n> a",
      );
    });

    test("`#` followed by `Enter` in a list item stays in it", () => {
      expect(fxInContainers).toTransformInput(
        (b) => [b.ul(b.li(b.p("a")), b.li(b.p("#<cursor>")))],
        "cursor",
        "{Enter}b",
        (b) => [b.ul(b.li(b.p("a")), b.li(b.heading({ level: 1 }), b.p("b")))],
        "* a\n* #\n  b",
      );
    });

    test("`Enter` in the middle of the line splits it", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("#<cursor>a")],
        "cursor",
        "{Enter}",
        (b) => [b.p("#"), b.p("a")],
        "\\#\n\na",
      );
    });

    test("rejects seven `#`", () => {
      expect(fx).toTransformBlockInput(
        "####### Hello World!",
        (b) => [b.p("####### Hello World!")],
        "\\####### Hello World!",
      );
    });

    test("inline code `#` followed by a space stays inline code", () => {
      expect(fxWithInlineCode).toTransformInput(
        (b) => [b.p(b.code("#"), "<cursor>")],
        "cursor",
        " ",
        (b) => [b.p(b.code("#"), " ")],
        "`#`&#x20;",
      );
    });

    test("inline code `#` followed by `Enter` stays inline code", () => {
      expect(fxWithInlineCode).toTransformInput(
        (b) => [b.p(b.code("#"), "<cursor>")],
        "cursor",
        "{Enter}a",
        (b) => [b.p(b.code("#")), b.p("a")],
        "`#`\n\na",
      );
    });
  });

  describe("DOM", () => {
    test.each([[1], [3], [6]])("parses <h%i>", (level) => {
      const tag = `h${String(level)}`;

      expect(fx).toParseDOM(`<${tag}>Hello</${tag}>`, (b) => [
        b.heading({ level }, "Hello"),
      ]);
    });

    test.each([[1], [4]])("renders level %i", (level) => {
      const tag = `h${String(level)}`;

      expect(fx).toRenderDOM(
        (b) => [b.heading({ level }, "Hello")],
        `<${tag}>Hello</${tag}>`,
      );
    });
  });
});
