import { describe, expect, test } from "vitest";

import { BoldExtension } from "../../src/syntax-extensions/BoldExtension";
import { BreakExtension } from "../../src/syntax-extensions/BreakExtension";
import { HeadingExtension } from "../../src/syntax-extensions/HeadingExtension";
import { HTMLBlockExtension } from "../../src/syntax-extensions/HTMLBlockExtension";
import { HTMLInlineExtension } from "../../src/syntax-extensions/HTMLInlineExtension";
import { InlineCodeExtension } from "../../src/syntax-extensions/InlineCodeExtension";
import { LinkExtension } from "../../src/syntax-extensions/LinkExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

describe("HTMLInlineExtension", () => {
  const fx = createExtensionFixture(new HTMLInlineExtension(), [
    new LinkExtension(),
    new BoldExtension(),
    new HTMLBlockExtension(),
    new InlineCodeExtension(),
  ]);
  const fxAlone = createExtensionFixture(new HTMLInlineExtension());
  const fxWithBreak = createExtensionFixture(new HTMLInlineExtension(), [
    new BreakExtension(),
    new HeadingExtension(),
  ]);

  test("handles the `html` unist node", () => {
    expect(fx).toHandleUnistNode("html");
  });

  test("provides the `html_inline` ProseMirror node", () => {
    expect(fx).toProvideNode("html_inline");
  });

  describe("matches unist nodes", () => {
    test("matches `html`", () => {
      expect(fx).toMatchUnistNode({ type: "html", value: "<b>" });
    });

    test("does not match other nodes", () => {
      expect(fx).not.toMatchUnistNode({ type: "other" });
    });
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode({ type: "html", value: "<b>" }, (b) => [
      b.html_inline({ value: "<b>" }),
    ]);
  });

  test("matches an `html_inline` ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.html_inline({ value: "<b>" }));
  });

  test("does not match an `html_block` ProseMirror node", () => {
    expect(fx).not.toMatchProseMirrorNode((b) =>
      b.html_block({ value: "<div>" }),
    );
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.html_inline({ value: "<b>" }),
      [{ type: "html", value: "<b>" }],
    );
  });

  describe("round-trips Markdown", () => {
    test("a pair of tags", () => {
      expect(fx).toRoundTripMarkdown("a <b>c</b> d", (b) => [
        b.p(
          "a ",
          b.html_inline({ value: "<b>" }),
          "c",
          b.html_inline({ value: "</b>" }),
          " d",
        ),
      ]);
    });

    test("a comment", () => {
      expect(fx).toRoundTripMarkdown("a <!-- b --> c", (b) => [
        b.p("a ", b.html_inline({ value: "<!-- b -->" }), " c"),
      ]);
    });

    test("a tag over several lines", () => {
      expect(fx).toRoundTripMarkdown('a <span\ntitle="b">', (b) => [
        b.p("a ", b.html_inline({ value: '<span\ntitle="b">' })),
      ]);
    });

    test("with marks", () => {
      expect(fx).toRoundTripMarkdown(
        "[a <br> **b <br> c**](https://example.test)",
        (b) => [
          b.p(
            b.link(
              { href: "https://example.test" },
              "a ",
              b.html_inline({ value: "<br>" }),
              " ",
              b.strong("b ", b.html_inline({ value: "<br>" }), " c"),
            ),
          ),
        ],
      );
    });

    test("next to a block", () => {
      expect(fx).toRoundTripMarkdown("<div>\n\na <br>", (b) => [
        b.html_block({ value: "<div>" }),
        b.p("a ", b.html_inline({ value: "<br>" })),
      ]);
    });

    test("not in inline code", () => {
      expect(fx).toRoundTripMarkdown("`<br />`", (b) => [
        b.p(b.code("<br />")),
      ]);
    });

    test("without HTMLBlockExtension", () => {
      expect(fxAlone).toRoundTripMarkdown("a <br>", (b) => [
        b.p("a ", b.html_inline({ value: "<br>" })),
      ]);
    });
  });

  describe("hard break before inline HTML", () => {
    test("is a space before a tag that can start an HTML block", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a<cursor>", b.html_inline({ value: "<div>" }), "b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.p("a", b.br(), b.html_inline({ value: "<div>" }), "b")],
        "a <div>b",
      );
    });

    test("is a character reference after another hard break", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [
          b.p("a", b.br(), "<cursor>", b.html_inline({ value: "<div>" }), "b"),
        ],
        "cursor",
        "{Mod-Enter}",
        (b) => [
          b.p("a", b.br(), b.br(), b.html_inline({ value: "<div>" }), "b"),
        ],
        "a\\\n&#x20;<div>b",
      );
    });

    test("is a character reference at the start of a level 2 heading", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [
          b.heading(
            { level: 2 },
            "<cursor>",
            b.html_inline({ value: "<!-- c -->" }),
          ),
        ],
        "cursor",
        "{Mod-Enter}",
        (b) => [
          b.heading(
            { level: 2 },
            b.br(),
            b.html_inline({ value: "<!-- c -->" }),
          ),
        ],
        "&#x20;<!-- c -->\n----------------",
      );
    });

    test("is kept before a tag that can't start an HTML block", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a<cursor>", b.html_inline({ value: "<span>" }), "b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.p("a", b.br(), b.html_inline({ value: "<span>" }), "b")],
        "a\\\n<span>b",
      );
    });

    test("is kept before other inline content", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a<cursor>b")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.p("a", b.br(), "b")],
        "a\\\nb",
      );
    });
  });

  test("copies as its raw HTML", () => {
    expect(fx).toCopyText(
      (b) => [b.p("<a>a ", b.html_inline({ value: "<br>" }), " b<b>")],
      { anchor: "a", head: "b" },
      "a <br> b",
    );
  });

  test("does not parse DOM without HTML", () => {
    expect(fx).toParseDOM(
      '<p><code class="prosemirror-remark-html-inline">a</code></p>',
      (b) => [b.p(b.code("a"))],
    );
  });

  test("parses DOM", () => {
    expect(fx).toParseDOM(
      '<p>a <code class="prosemirror-remark-html-inline">&lt;br&gt;</code> <code>b</code></p>',
      (b) => [b.p("a ", b.html_inline({ value: "<br>" }), " ", b.code("b"))],
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p("a ", b.html_inline({ value: "<br>" }))],
      '<p>a <code class="prosemirror-remark-html-inline">&lt;br&gt;</code></p>',
    );
  });
});
