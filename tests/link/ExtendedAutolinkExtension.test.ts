import { Schema } from "prosemirror-model";
import { describe, expect, test } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { BreakExtension } from "../../src/extensions/BreakExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { ExtendedAutolinkExtension } from "../../src/link/ExtendedAutolinkExtension";
import { LinkExtension, removeLink } from "../../src/link/LinkExtension";
import { createExtensionFixture } from "../utils/fixture";

describe("ExtendedAutolinkExtension", () => {
  const fx = createExtensionFixture(new LinkExtension(), [
    new ExtendedAutolinkExtension(),
    new InlineCodeExtension(),
  ]);

  test("provides no input rules without the link mark", () => {
    const schema = new Schema<string, string>({
      nodes: { doc: { content: "text*" }, text: {} },
    });

    expect(
      new ExtendedAutolinkExtension().proseMirrorInputRules(schema),
    ).toStrictEqual([]);
  });

  describe("removeLink", () => {
    test.each([
      ["https://a.test", "https://a.test", "<https://a.test>"],
      ["www.a.test", "http://www.a.test", "[www.a.test](http://www.a.test)"],
      ["a@b.test", "mailto:a@b.test", "<a@b.test>"],
    ])("does not apply to %s", (text, href, md) => {
      expect(fx).not.toTransformCommand(
        (b) => [b.p("x ", b.link({ href }, text), " y")],
        5,
        removeLink(),
        (b) => [b.p("x ", b.link({ href }, text), " y")],
        `x ${md} y`,
      );
    });

    test("removes a link from other text", () => {
      expect(fx).toTransformCommand(
        (b) => [b.p(b.link({ href: "https://a.test" }, "li<cursor>nk"))],
        "cursor",
        removeLink(),
        (b) => [b.p("li<cursor>nk")],
        "link",
      );
    });

    test("removes a link from a URL in inline code", () => {
      expect(fx).toTransformCommand(
        (b) => [
          b.p(b.link({ href: "https://a.test" }, b.code("https://a.test"))),
        ],
        5,
        removeLink(),
        (b) => [b.p(b.code("https://a.test"))],
        "`https://a.test`",
      );
    });

    test("links a URL that linked elsewhere to itself", () => {
      expect(fx).toTransformCommand(
        (b) => [
          b.p(b.link({ href: "https://b.test", title: "t" }, "https://a.test")),
        ],
        5,
        removeLink(),
        (b) => [b.p(b.link({ href: "https://a.test" }, "https://a.test"))],
        "<https://a.test>",
      );
    });

    test("leaves only the URL in a longer link linked", () => {
      expect(fx).toTransformCommand(
        (b) => [b.p(b.link({ href: "https://b.test" }, "see https://a.test."))],
        5,
        removeLink(),
        (b) => [
          b.p(
            "see ",
            b.link({ href: "https://a.test" }, "https://a.test"),
            ".",
          ),
        ],
        "see <https://a.test>.",
      );
    });

    test("removes only the other links in a selection", () => {
      expect(fx).toTransformCommand(
        (b) => [
          b.p(
            "<a>",
            b.link({ href: "https://a.test" }, "https://a.test"),
            " and ",
            b.link({ href: "https://b.test" }, "link"),
            "<b>",
          ),
        ],
        { anchor: "a", head: "b" },
        removeLink(),
        (b) => [
          b.p(
            b.link({ href: "https://a.test" }, "https://a.test"),
            " and link",
          ),
        ],
        "<https://a.test> and link",
      );
    });

    test("leaves unlinked URLs next to the link alone", () => {
      expect(fx).toTransformCommand(
        (b) => [
          b.p(
            "https://a.test ",
            b.link({ href: "https://b.test" }, "li<cursor>nk"),
          ),
        ],
        "cursor",
        removeLink(),
        (b) => [b.p("https://a.test li<cursor>nk")],
        "https\\://a.test link",
      );
    });

    test("applies to a URL without the extension", () => {
      expect(createExtensionFixture(new LinkExtension())).toTransformCommand(
        (b) => [b.p(b.link({ href: "https://a.test" }, "https://a.test"))],
        5,
        removeLink(),
        (b) => [b.p("https://a.test")],
        "https://a.test",
      );
    });
  });

  describe("input rule", () => {
    test.each([
      ["https://a.test", "https://a.test", "<https://a.test> x"],
      ["www.a.test", "http://www.a.test", "[www.a.test](http://www.a.test) x"],
      ["a@b.test", "mailto:a@b.test", "<a@b.test> x"],
    ])("matches %s followed by a space", (text, href, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        `${text} x`,
        (b) => [b.p(b.link({ href }, text), " x")],
        md,
      );
    });

    test("matches after text", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("see <cursor>")],
        "cursor",
        "https://a.test x",
        (b) => [
          b.p(
            "see ",
            b.link({ href: "https://a.test" }, "https://a.test"),
            " x",
          ),
        ],
        "see <https://a.test> x",
      );
    });

    test("matches followed by Enter", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "https://a.test{Enter}",
        (b) => [
          b.p(b.link({ href: "https://a.test" }, "https://a.test")),
          b.p("<cursor>"),
        ],
        "<https://a.test>",
      );
    });

    test("leaves out trailing punctuation", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "(https://a.test/x). x",
        (b) => [
          b.p(
            "(",
            b.link({ href: "https://a.test/x" }, "https://a.test/x"),
            "). x",
          ),
        ],
        "(<https://a.test/x>). x",
      );
    });

    test.each([["a.test"], ["https:"], ["foo"]])(
      "does not match %s",
      (text) => {
        expect(fx).toTransformInput(
          (b) => [b.p("<cursor>")],
          "cursor",
          `${text} x`,
          (b) => [b.p(`${text} x`)],
          `${text} x`,
        );
      },
    );

    test("matches after a [ that isn't closed", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[see https://a.test x",
        (b) => [
          b.p(
            "[see ",
            b.link({ href: "https://a.test" }, "https://a.test"),
            " x",
          ),
        ],
        "\\[see <https://a.test> x",
      );
    });

    test("leaves the URL of an inline link being typed to the inline link", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        '[[text](https://a.test "A title")',
        (b) => [
          b.p(
            b.link(
              { href: "https://a.test", title: "A title" },
              "text<cursor>",
            ),
          ),
        ],
        '[text](https://a.test "A title")',
      );
    });

    test("matches after a line that starts like a block", () => {
      expect(fx).toTransformTextInput(
        (b) => [b.p("foo\n- https://a.test<cursor>")],
        "cursor",
        " ",
        (b) => [
          b.p(
            "foo\n- ",
            b.link({ href: "https://a.test" }, "https://a.test"),
            " <cursor>",
          ),
        ],
        "foo\n\\- <https://a.test>&#x20;",
      );
    });

    test("matches when the space replaces a selection after the literal", () => {
      expect(fx).toTransformTextInput(
        (b) => [b.p("https://a.test<a>xyz<b>")],
        { anchor: "a", head: "b" },
        " ",
        (b) => [
          b.p(
            b.link({ href: "https://a.test" }, "https://a.test"),
            " <cursor>",
          ),
        ],
        "<https://a.test>&#x20;",
      );
    });

    test("matches when the space comes with the end of the literal", () => {
      expect(fx).toTransformTextInput(
        (b) => [b.p("a www.a.te<cursor>")],
        "cursor",
        "st ",
        (b) => [
          b.p(
            "a ",
            b.link({ href: "http://www.a.test" }, "www.a.test"),
            " <cursor>",
          ),
        ],
        "a [www.a.test](http://www.a.test)&#x20;",
      );
    });

    test("lets an inline link take over a literal in its text", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[see www.a.test now](https://b.test)",
        (b) => [
          b.p(b.link({ href: "https://b.test" }, "see www.a.test now<cursor>")),
        ],
        "[see www.a.test now](https://b.test)",
      );
    });

    test("resolves an escape next to a literal in the link text", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[see www.a.test \\] now](https://b.test)",
        (b) => [
          b.p(
            b.link({ href: "https://b.test" }, "see www.a.test ] now<cursor>"),
          ),
        ],
        "[see www.a.test \\] now](https://b.test)",
      );
    });

    test("lets an inline link follow a literal directly", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "www.a.test/[[x](https://b.test)",
        (b) => [
          b.p("www.a.test/", b.link({ href: "https://b.test" }, "x<cursor>")),
        ],
        "www\\.a.test/[x](https://b.test)",
      );
    });

    test("does not match a literal in the title of an unfinished inline link", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        '[[a](https://a.test "see www.b.test ',
        (b) => [b.p('[a](https://a.test "see www.b.test <cursor>')],
        '\\[a]\\(https\\://a.test "see www\\.b.test&#x20;',
      );
    });

    test("lets an inline link take over a literal in its title", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        '[[text](https://b.test "see www.a.test now")',
        (b) => [
          b.p(
            b.link(
              { href: "https://b.test", title: "see www.a.test now" },
              "text<cursor>",
            ),
          ),
        ],
        '[text](https://b.test "see www.a.test now")',
      );
    });

    test("does not match when inline code is toggled for the space", () => {
      const editor = renderProseMirror(fx.b.doc(fx.b.p("https://a.test")), {
        editorProps: { plugins: fx.pmu.plugins() },
      });
      editor.setSelection("end");
      editor.command((state, dispatch) => {
        dispatch?.(state.tr.addStoredMark(state.schema.marks["code"].create()));
        return true;
      });
      editor.type(" ");

      expect(editor.doc).toEqualProseMirrorNode(
        fx.b.doc(fx.b.p("https://a.test", fx.b.code(" "))),
      );
    });

    test("matches after a [ that isn't closed when a character reference follows", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[www.a.test&amp; x",
        (b) => [
          b.p(
            "[",
            b.link({ href: "http://www.a.test" }, "www.a.test"),
            "&amp; x",
          ),
        ],
        "\\[[www.a.test](http://www.a.test)\\&amp; x",
      );
    });

    test("leaves the URL of an inline link being typed after a space to the inline link", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[text]( www.a.test x",
        (b) => [b.p("[text]( www.a.test x")],
        "\\[text]\\( www\\.a.test x",
      );
    });

    test("matches right after inline code", () => {
      expect(fx).toTransformInput(
        (b) => [b.p(b.code("x"), "<cursor>")],
        "cursor",
        "https://a.test x",
        (b) => [
          b.p(
            b.code("x"),
            b.link({ href: "https://a.test" }, "https://a.test"),
            " x",
          ),
        ],
        "`x`<https://a.test> x",
      );
    });

    test("matches right after a hard break", () => {
      const fxWithBreak = createExtensionFixture(new LinkExtension(), [
        new ExtendedAutolinkExtension(),
        new BreakExtension(),
      ]);

      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a", b.br(), "<cursor>")],
        "cursor",
        "www.a.test x",
        (b) => [
          b.p(
            "a",
            b.br(),
            b.link({ href: "http://www.a.test" }, "www.a.test"),
            " x",
          ),
        ],
        "a\\\n[www.a.test](http://www.a.test) x",
      );
    });

    test("does not match formatting in part of a literal", () => {
      const fxWithBold = createExtensionFixture(new LinkExtension(), [
        new ExtendedAutolinkExtension(),
        new BoldExtension(),
      ]);

      expect(fxWithBold).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "https://a.test/**b**/c x",
        (b) => [b.p("https://a.test/", b.strong("b"), "/c x")],
        "https\\://a.test/**b**/c x",
      );
    });

    test("does not match inline code", () => {
      expect(fx).toTransformInput(
        (b) => [b.p(b.code("https://a.test"), "<cursor>")],
        "cursor",
        " x",
        (b) => [b.p(b.code("https://a.test"), " x")],
        "`https://a.test` x",
      );
    });

    test("does not match inside a link", () => {
      expect(fx).toTransformInput(
        (b) => [
          b.p(b.link({ href: "https://b.test" }, "https://a.test<cursor>")),
        ],
        "cursor",
        " x",
        (b) => [
          b.p(b.link({ href: "https://b.test" }, "https://a.test"), " x"),
        ],
        "[https://a.test](https://b.test) x",
      );
    });
  });
});
