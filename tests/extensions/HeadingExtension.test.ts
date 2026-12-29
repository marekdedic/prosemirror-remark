import type { NodeSpec } from "prosemirror-model";

import { toggleMark } from "prosemirror-commands";
import { describe, expect, test } from "vitest";

import { BlockquoteExtension } from "../../src/extensions/BlockquoteExtension";
import { BoldExtension } from "../../src/extensions/BoldExtension";
import { BreakExtension } from "../../src/extensions/BreakExtension";
import { HeadingExtension } from "../../src/extensions/HeadingExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { HTMLInlineExtension } from "../../src/html/HTMLInlineExtension";
import { ImageExtension } from "../../src/image/ImageExtension";
import { UnorderedListExtension } from "../../src/list/UnorderedListExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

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

  describe("converts unist -> ProseMirror", () => {
    test("depth 3", () => {
      expect(fx).toConvertUnistNode(
        u("heading", { depth: 3 }, "Hello World!"),
        (b) => [b.heading({ level: 3 }, "Hello World!")],
      );
    });

    test("with an image", () => {
      expect(fxWithInlineNodes).toConvertUnistNode(
        u(
          "heading",
          { depth: 1 },
          "a ",
          { type: "image", url: "https://example.test" },
          " b",
        ),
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
        u("heading", { depth: 2 }, "a", { type: "break" }, "b"),
        (b) => [b.heading({ level: 2 }, "a", b.br(), "b")],
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("empty heading", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.heading({ level: 4 }),
        [u("heading", { depth: 4 })],
      );
    });

    test("depth 3 with content", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.heading({ level: 3 }, "Hello World!"),
        [u("heading", { depth: 3 }, "Hello World!")],
      );
    });
  });

  describe("keymap `#` increases the level", () => {
    test.each([
      [1, 2],
      [5, 6],
    ])("level %i -> %i", (from, to) => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: from }, "Hello")],
        "start",
        "#",
        (b) => [b.heading({ level: to }, "<cursor>Hello")],
        `${"#".repeat(to)} Hello`,
      );
    });

    test("level 6 is capped and inserts a literal `#`", () => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: 6 }, "Hello")],
        "start",
        "#",
        (b) => [b.heading({ level: 6 }, "#<cursor>Hello")],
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
        (b) => [b.heading({ level: 1 }, "<cursor>Hello")],
        "# Hello",
      );
    });

    test("level 1 -> paragraph", () => {
      expect(fx).toTransformInput(
        (b) => [b.heading({ level: 1 }, "Hello")],
        "start",
        "{Shift-Tab}",
        (b) => [b.p("<cursor>Hello")],
        "Hello",
      );
    });
  });

  describe("heading levels with extra attributes", () => {
    class IdentifiedHeadingExtension extends HeadingExtension {
      public override proseMirrorNodeSpec(): NodeSpec {
        const spec = super.proseMirrorNodeSpec();
        return { ...spec, attrs: { ...spec.attrs, id: { default: null } } };
      }
    }

    const withIds = createExtensionFixture(new IdentifiedHeadingExtension());

    test.each([
      ["#", 3],
      ["{Tab}", 3],
      ["{Shift-Tab}", 1],
      ["{Backspace}", 1],
    ] as const)("%s keeps the heading's id", (input, level) => {
      expect(withIds).toTransformInput(
        (b) => [b.heading({ id: "x", level: 2 }, "Hello")],
        "start",
        input,
        (b) => [b.heading({ id: "x", level }, "<cursor>Hello")],
        `${"#".repeat(level)} Hello`,
      );
    });

    test.each([
      ["#", 1],
      ["###", 3],
      ["######", 6],
    ])("`%s ` in a level 6 heading keeps its id", (hashes, level) => {
      expect(withIds).toTransformInput(
        (b) => [b.heading({ id: "x", level: 6 }, "Hello")],
        "start",
        `${hashes} `,
        (b) => [b.heading({ id: "x", level }, "<cursor>Hello")],
        `${hashes} Hello`,
      );
    });

    test("Mod-Shift-4 keeps each heading's own id in a mixed selection", () => {
      expect(withIds).toTransformInput(
        (b) => [
          b.heading({ id: "x", level: 2 }, "a<from>b"),
          b.p("c"),
          b.heading({ id: "y", level: 1 }, "d<to>e"),
        ],
        { anchor: "from", head: "to" },
        "{Mod-Shift-4}",
        (b) => [
          b.heading({ id: "x", level: 4 }, "a<anchor>b"),
          b.heading({ level: 4 }, "c"),
          b.heading({ id: "y", level: 4 }, "d<head>e"),
        ],
        "#### ab\n\n#### c\n\n#### de",
      );
    });

    test("a shortcut for the current level does not apply", () => {
      expect(withIds).toReportKeymapApplicability(
        (b) => [b.heading({ id: "x", level: 2 }, "He<cursor>llo")],
        "cursor",
        "Shift-Mod-2",
        false,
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
        [u("heading", { depth: 2 })],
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
        (b) => [b.heading({ level: 2 }, "a", b.br(), "<cursor>b")],
        "a\\\nb\n-",
      );
    });

    test("`Mod-Enter` in a level 3 heading becomes a space", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.heading({ level: 3 }, "a<cursor>b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.heading({ level: 3 }, "a", b.br(), "<cursor>b")],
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
          u("heading", { depth: 2 }, "a ", {
            type: "html",
            value: '<a\nhref="x">',
          }),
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
            u(
              "heading",
              { depth: level },
              u("strong", { type: "html", value: '<a href="x">' }, "b"),
            ),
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
          u(
            "heading",
            { depth: 1 },
            { type: "html", value: "<div>" },
            "a",
            " ",
            "b",
          ),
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
          u(
            "heading",
            { depth: 2 },
            { type: "html", value: '<div class="x">' },
            "a",
          ),
        ],
      );
    });
  });

  test("inline code over several lines is put on one line in a level 3 heading", () => {
    expect(fxWithInlineNodes).toConvertProseMirrorNode(
      (b) => b.heading({ level: 3 }, b.code("a\nb")),
      [u("heading", { depth: 3 }, { type: "inlineCode", value: "a b" })],
    );
  });

  describe("input rules", () => {
    test("keeps an image in the paragraph", () => {
      expect(fxWithInlineNodes).toTransformInput(
        (b) => [b.p("<cursor>a ", b.img({ src: "https://example.test" }))],
        "cursor",
        "# ",
        (b) => [
          b.heading(
            { level: 1 },
            "<cursor>a ",
            b.img({ src: "https://example.test" }),
          ),
        ],
        "# a ![](https://example.test)",
      );
    });

    test.each([[1], [2], [6]])("level %i from `#`", (level) => {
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
        (b) => [b.p("#"), b.p("<cursor>a")],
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
        (b) => [b.p(b.code("#"), " <cursor>")],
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
