import { describe, expect, test } from "vitest";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { BreakExtension } from "../../src/extensions/BreakExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

describe("ItalicExtension", () => {
  const fx = createExtensionFixture(new ItalicExtension(), [
    new BoldExtension(),
    new BreakExtension(),
  ]);

  test("handles the `emphasis` unist node", () => {
    expect(fx).toHandleUnistNode("emphasis");
  });

  test("provides the `em` ProseMirror mark", () => {
    expect(fx).toProvideMark("em");
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode(u("emphasis", "Hello World!"), (b) => [
      b.em("Hello World!"),
    ]);
  });

  describe("converts ProseMirror -> unist", () => {
    test("plain", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.em("Hello World!"),
        [u("emphasis", "Hello World!")],
      );
    });
  });

  describe("keymap {Mod-i}", () => {
    test("no-op on empty selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "{Mod-i}",
        (b) => [b.p()],
        "",
      );
    });

    test("wraps the selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<from>cd<to>ef")],
        { anchor: "from", head: "to" },
        "{Mod-i}",
        (b) => [b.p("ab<anchor>", b.em("cd"), "<head>ef")],
        "ab*cd*ef",
      );
    });
  });

  describe("keymap {Mod-I}", () => {
    test("no-op on empty selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "{Mod-I}",
        (b) => [b.p()],
        "",
      );
    });

    test("wraps the selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<from>cd<to>ef")],
        { anchor: "from", head: "to" },
        "{Mod-I}",
        (b) => [b.p("ab<anchor>", b.em("cd"), "<head>ef")],
        "ab*cd*ef",
      );
    });
  });

  describe("input rules", () => {
    test("matches *Test*", () => {
      expect(fx).toTransformInlineInput(
        "*Test*",
        (b) => [b.em("Test")],
        "*Test*",
      );
    });

    test("matches *Hello World*", () => {
      expect(fx).toTransformInlineInput(
        "*Hello World*",
        (b) => [b.em("Hello World")],
        "*Hello World*",
      );
    });

    test("matches * across a paragraph break", () => {
      expect(fx).toTransformInlineInput(
        "*Test*{Enter}",
        (b) => [b.em("Test")],
        "*Test*",
      );
    });

    test("matches _ across a paragraph break", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "_Test_{Enter}",
        (b) => [b.p(b.em("Test")), b.p()],
        "*Test*",
      );
    });

    test.each([
      ["_Test_ ", "", " "],
      ["(_Test_)", "(", ")"],
      ["a _Test_, b", "a ", ", b"],
      ["€_Test_€", "€", "€"],
    ])(
      "matches _ next to whitespace or punctuation: %s",
      (input, before, after) => {
        expect(fx).toTransformInput(
          (b) => [b.p()],
          "start",
          input,
          (b) => [b.p(before, b.em("Test"), after)],
          `${before}*Test*${after === " " ? "&#x20;" : after}`,
        );
      },
    );

    test("matches _ around a word containing it", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "_foo_bar_ ",
        (b) => [b.p(b.em("foo_bar"), " ")],
        "*foo_bar*&#x20;",
      );
    });

    test.each([
      ["foo_bar_baz ", "foo_bar_baz&#x20;"],
      ["foo_bar_ ", "foo_bar\\_&#x20;"],
      ["_foo_bar ", "\\_foo_bar&#x20;"],
      ["1_2_3 ", "1_2_3&#x20;"],
      ["příliš_žluťoučký_kůň ", "příliš_žluťoučký_kůň&#x20;"],
    ])("does not match _ inside a word: %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test.each([
      ["*a** b", "a", "* b", "*a*\\* b"],
      ["*a**. b", "a", "*. b", "*a*\\*. b"],
      ["*a*** b", "a", "** b", "*a*\\*\\* b"],
      ["*a b** c", "a b", "* c", "*a b*\\* c"],
      ["_a__ b", "a", "_ b", "*a*\\_ b"],
      ["_a__. b", "a", "_. b", "*a*\\_. b"],
    ])(
      "keeps extra closing delimiters as text: %s",
      (input, content, after, md) => {
        expect(fx).toTransformInput(
          (b) => [b.p()],
          "start",
          input,
          (b) => [b.p(b.em(content), `${after}<cursor>`)],
          md,
        );
      },
    );

    test("keeps an extra closing delimiter as text before a paragraph break", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "*a**{Enter}",
        (b) => [b.p(b.em("a"), "*"), b.p("<cursor>")],
        "*a*\\*",
      );
    });

    test("does not close at delimiters that can open bold", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "*a **b** c* ",
        (b) => [b.p(b.em("a ", b.strong("b"), " c"), " <cursor>")],
        "*a **b** c*&#x20;",
      );
    });

    test.each([
      ["*a**b ", "\\*a\\*\\*b&#x20;"],
      ["*a ** ", "\\*a \\*\\*&#x20;"],
    ])("does not match %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test("does not match *Test_", () => {
      expect(fx).toTransformInlineInput("*Test_", () => ["*Test_"], {
        intraword: "\\*Test_",
        spaced: "\\*Test\\_",
      });
    });

    test.each([
      ["\\*a\\* ", "\\\\\\*a\\\\\\*&#x20;"],
      ["\\*a* ", "\\\\\\*a\\*&#x20;"],
      ["*a\\* ", "\\*a\\\\\\*&#x20;"],
      ["\\_a\\_ ", "\\\\\\_a\\\\\\_&#x20;"],
      ["\\\\\\*a* ", "\\\\\\\\\\\\\\*a\\*&#x20;"],
    ])("does not match escaped delimiters: %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test.each([
      ["\\\\*a* ", "\\\\", "a", "\\\\\\\\*a*&#x20;"],
      ["*a\\\\* ", "", "a\\\\", "*a\\\\\\\\*&#x20;"],
      ["\\**a* ", "\\*", "a", "\\\\\\**a*&#x20;"],
      ["*a\\*b* ", "", "a\\*b", "*a\\\\\\*b*&#x20;"],
      ["\\*a *b* ", "\\*a ", "b", "\\\\\\*a *b*&#x20;"],
    ])("matches unescaped delimiters: %s", (input, before, content, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(before, b.em(content), " ")],
        md,
      );
    });
  });

  test.each([
    ["*", "a\\*b* "],
    ["", "*a\\*b* "],
  ])("keeps escapes in text typed at once after %j", (before, input) => {
    expect(fx).toTransformTextInput(
      (b) => [b.p(`${before}<cursor>`)],
      "cursor",
      input,
      (b) => [b.p(b.em("a\\*b"), " <cursor>")],
      "*a\\\\\\*b*&#x20;",
    );
  });

  test("closes after text typed before a character outside the BMP", () => {
    expect(fx).toTransformTextInput(
      (b) => [b.p("*a*<cursor>")],
      "cursor",
      "\u{1F600}",
      (b) => [b.p(b.em("a"), "\u{1F600}<cursor>")],
      "*a*\u{1F600}",
    );
  });

  test("does not close between a symbol outside the BMP and a letter", () => {
    expect(fx).toTransformInput(
      (b) => [b.p("*\u{1F600}*<cursor>")],
      "cursor",
      "a",
      (b) => [b.p("*\u{1F600}*a<cursor>")],
      "\\*\u{1F600}\\*a",
    );
  });

  test("a delimiter after a hard break can open italic, but not close it", () => {
    expect(fx).toTransformInput(
      (b) => [b.p("*a", b.br(), "*.b<cursor>")],
      "cursor",
      "* c",
      (b) => [b.p("*a", b.br(), b.em(".b"), " c<cursor>")],
      "\\*a\\\n*.b* c",
    );
  });

  describe("parses DOM", () => {
    test("<i>", () => {
      expect(fx).toParseDOM("<p><i>Hello</i></p>", (b) => [b.p(b.em("Hello"))]);
    });

    test("<em>", () => {
      expect(fx).toParseDOM("<p><em>Hello</em></p>", (b) => [
        b.p(b.em("Hello")),
      ]);
    });

    test("font-style: italic", () => {
      expect(fx).toParseDOM(
        '<p><span style="font-style: italic">Hello</span></p>',
        (b) => [b.p(b.em("Hello"))],
      );
    });

    test("font-style: oblique", () => {
      expect(fx).toParseDOM(
        '<p><span style="font-style: oblique">Hello</span></p>',
        (b) => [b.p("Hello")],
      );
    });

    test("font-style: normal", () => {
      expect(fx).toParseDOM(
        '<p><span style="font-style: normal">Hello</span></p>',
        (b) => [b.p("Hello")],
      );
    });

    test.each([
      ['<p><i style="font-style: normal">Hello</i></p>'],
      ['<p><em style="font-style: normal">Hello</em></p>'],
    ])("not italic: %s", (html) => {
      expect(fx).toParseDOM(html, (b) => [b.p("Hello")]);
    });

    test.each([
      ['<p><em>a<span style="font-style: normal">b</span></em></p>'],
      ['<p><em>a<i style="font-style: normal">b</i></em></p>'],
    ])("not italic inside italic: %s", (html) => {
      expect(fx).toParseDOM(html, (b) => [b.p(b.em("a"), "b")]);
    });
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p(b.em("Hello"))],
      "<p><em>Hello</em></p>",
    );
  });
});
