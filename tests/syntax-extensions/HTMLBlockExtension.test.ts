import type { Node as ProseMirrorNode } from "prosemirror-model";

import { describe, expect, test } from "vitest";

import { BlockquoteExtension } from "../../src/syntax-extensions/BlockquoteExtension";
import { HTMLBlockExtension } from "../../src/syntax-extensions/HTMLBlockExtension";
import { HTMLInlineExtension } from "../../src/syntax-extensions/HTMLInlineExtension";
import { UnorderedListExtension } from "../../src/syntax-extensions/UnorderedListExtension";
import { htmlKind } from "../../src/utils/htmlKind";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

describe("HTMLBlockExtension", () => {
  const fx = createExtensionFixture(new HTMLBlockExtension(), [
    new BlockquoteExtension(),
    new HTMLInlineExtension(),
    new UnorderedListExtension(),
  ]);
  const fxAlone = createExtensionFixture(new HTMLBlockExtension());
  const fxList = createExtensionFixture(new HTMLBlockExtension(), [
    new UnorderedListExtension(),
  ]);

  test("handles the `html` unist node", () => {
    expect(fx).toHandleUnistNode("html");
  });

  test("provides the `html_block` ProseMirror node", () => {
    expect(fx).toProvideNode("html_block");
  });

  describe("matches unist nodes", () => {
    test("does not match `html` outside of a parsed tree", () => {
      expect(fx).not.toMatchUnistNode({ type: "html", value: "<div>" });
    });

    test("does not match other nodes", () => {
      expect(fx).not.toMatchUnistNode({ type: "other" });
    });
  });

  test("matches an `html_block` ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.html_block({ value: "<div>" }));
  });

  test("does not match an `html_inline` ProseMirror node", () => {
    expect(fx).not.toMatchProseMirrorNode((b) =>
      b.html_inline({ value: "<b>" }),
    );
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.html_block({ value: "<div>\n*a*\n</div>" }),
      [{ type: "html", value: "<div>\n*a*\n</div>" }],
    );
  });

  describe("round-trips Markdown", () => {
    test("a block", () => {
      expect(fx).toRoundTripMarkdown("<div>\n*a*\n</div>", (b) => [
        b.html_block({ value: "<div>\n*a*\n</div>" }),
      ]);
    });

    test("a comment", () => {
      expect(fx).toRoundTripMarkdown("<!-- a\n\nb -->", (b) => [
        b.html_block({ value: "<!-- a\n\nb -->" }),
      ]);
    });

    test("Markdown between blocks", () => {
      expect(fx).toRoundTripMarkdown(
        "<details>\n<summary>a</summary>\n\nb\n\n</details>",
        (b) => [
          b.html_block({ value: "<details>\n<summary>a</summary>" }),
          b.p("b"),
          b.html_block({ value: "</details>" }),
        ],
      );
    });

    test("in a blockquote", () => {
      expect(fx).toRoundTripMarkdown("> <div>a</div>", (b) => [
        b.blockquote(b.html_block({ value: "<div>a</div>" })),
      ]);
    });

    test("in a list item", () => {
      expect(fx).toRoundTripMarkdown("* <div>a</div>", (b) => [
        b.ul(b.li(b.html_block({ value: "<div>a</div>" }))),
      ]);
    });

    test("without HTMLInlineExtension", () => {
      expect(fxAlone).toRoundTripMarkdown("<div>a</div>", (b) => [
        b.html_block({ value: "<div>a</div>" }),
      ]);
    });
  });

  describe("in a tight list", () => {
    test.each([
      [
        "before a paragraph, if it ends at a blank line",
        "<div>a</div>",
        "before",
        true,
        "* <div>a</div>\n\n  a\n\n* c",
      ],
      [
        "after a paragraph, if it can't interrupt it",
        "<span>",
        "after",
        true,
        "* a\n\n  <span>\n\n* c",
      ],
      [
        "after a paragraph, if it can interrupt it",
        "<div>a</div>",
        "after",
        false,
        "* a\n  <div>a</div>\n* c",
      ],
      [
        "before a paragraph, if it ends at its end condition",
        "<pre>a</pre>",
        "before",
        false,
        "* <pre>a</pre>\n  a\n* c",
      ],
      [
        "after a paragraph, if it is indented and can interrupt it",
        " <div>a</div>",
        "after",
        false,
        "* a\n   <div>a</div>\n* c",
      ],
    ])("%s", (_, value, side, spread, markdown) => {
      expect(fxList).toTransformCommand(
        (b) => [b.ul(b.li(b.p("a<cursor>")), b.li(b.p("c")))],
        "cursor",
        (state, dispatch) => {
          const { $from } = state.selection;
          dispatch?.(
            state.tr.insert(
              side === "before" ? $from.before() : $from.after(),
              fxList.b.html_block({ value }) as unknown as ProseMirrorNode,
            ),
          );
          return true;
        },
        (b) => {
          const html = b.html_block({ value });
          return [
            b.ul(
              { spread },
              b.li(
                ...(side === "before" ? [html, b.p("a")] : [b.p("a"), html]),
              ),
              b.li(b.p("c")),
            ),
          ];
        },
        markdown,
      );
    });

    test.each([
      ["* <div>a</div>\n\n  a", true],
      ["* a\n  <div>a</div>", false],
    ])("%j round-trips", (markdown, spread) => {
      expect(fxList).toRoundTripMarkdown(markdown, (b) => [
        b.ul(
          { spread },
          b.li(
            ...(spread
              ? [b.html_block({ value: "<div>a</div>" }), b.p("a")]
              : [b.p("a"), b.html_block({ value: "<div>a</div>" })]),
          ),
        ),
      ]);
    });

    test("with indented HTML after a paragraph round-trips", () => {
      expect(fxList).toRoundTripMarkdown("* a\n   <div>b</div>\n* c", (b) => [
        b.ul(
          { spread: false },
          b.li(b.p("a"), b.html_block({ value: " <div>b</div>" })),
          b.li(b.p("c")),
        ),
      ]);
    });

    test("with indented HTML between paragraphs round-trips", () => {
      expect(fxList).toRoundTripMarkdown(
        "* a\n   <pre>b</pre>\n  c\n* d",
        (b) => [
          b.ul(
            { spread: false },
            b.li(b.p("a"), b.html_block({ value: " <pre>b</pre>" }), b.p("c")),
            b.li(b.p("d")),
          ),
        ],
      );
    });
  });

  test("copies as its raw HTML", () => {
    expect(fx).toCopyText(
      (b) => [b.p("<a>a"), b.html_block({ value: "<div>\n*b*" }), b.p("c<b>")],
      { anchor: "a", head: "b" },
      "a\n\n<div>\n*b*\n\nc",
    );
  });

  describe("parses DOM", () => {
    test("with HTML", () => {
      expect(fx).toParseDOM(
        '<pre class="prosemirror-remark-html-block"><code>&lt;div&gt;\n*a*</code></pre>',
        (b) => [b.html_block({ value: "<div>\n*a*" })],
      );
    });

    test.each([[" "], ["   "]])("with HTML indented by %j", (indent) => {
      expect(fx).toParseDOM(
        `<pre class="prosemirror-remark-html-block"><code>${indent}&lt;div&gt;\n  a</code></pre>`,
        (b) => [b.html_block({ value: `${indent}<div>\n  a` })],
      );
    });

    test.each([["    "], ["\t"], ["   \t"], [" \t "]])(
      "with HTML indented by %j, without the indentation",
      (indent) => {
        expect(fx).toParseDOM(
          `<pre class="prosemirror-remark-html-block"><code>${indent}&lt;div&gt;\n  a</code></pre>`,
          (b) => [b.html_block({ value: "<div>\n  a" })],
        );
      },
    );

    test.each([["# a"], [""]])("not with %j", (text) => {
      expect(fx).toParseDOM(
        `<pre class="prosemirror-remark-html-block"><code>${text}</code></pre>`,
        (b) => [b.p(text)],
      );
    });
  });

  test("pastes indented HTML in a tight list", () => {
    expect(fxList).toTransformPaste(
      (b) => [b.ul({ spread: false }, b.li(b.p("a<a>")), b.li(b.p("c")))],
      "a",
      {
        html: '<p>x</p><pre class="prosemirror-remark-html-block"><code>    &lt;div&gt;b&lt;/div&gt;</code></pre>',
        text: "x\n\n    <div>b</div>",
      },
      (b) => [
        b.ul(
          { spread: false },
          b.li(b.p("ax"), b.html_block({ value: "<div>b</div>" })),
          b.li(b.p("c")),
        ),
      ],
      "* ax\n  <div>b</div>\n* c",
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.html_block({ value: "<div>\n*a*" })],
      '<pre class="prosemirror-remark-html-block"><code>&lt;div&gt;\n*a*</code></pre>',
    );
  });

  test.each([
    ["<script>", 1],
    ['<PRE class="a">', 1],
    ["</pre>", 7],
    ["<pre/>", 7],
    ["<!-- a -->", 2],
    ["<?php ?>", 3],
    ["<!DOCTYPE html>", 4],
    ["<![CDATA[a]]>", 5],
    ["<div>", 6],
    ["</details>", 6],
    ["<span>", 7],
    [" <div>", 6],
    ["\t<pre>", 1],
    ["   <!-- a -->", 2],
    ["<custom-element>", 7],
    ["a", undefined],
    ["<!", undefined],
    ["< a>", undefined],
    ["  a", undefined],
  ])("htmlKind(%j) is %j", (value, kind) => {
    expect(htmlKind(value)).toBe(kind);
  });
});
