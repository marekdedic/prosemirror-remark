import { describe, expect, test } from "vitest";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

describe("BoldExtension", () => {
  const fx = createExtensionFixture(new BoldExtension(), [
    new ItalicExtension(),
  ]);

  test("handles the `strong` unist node", () => {
    expect(fx).toHandleUnistNode("strong");
  });

  test("provides the `strong` ProseMirror mark", () => {
    expect(fx).toProvideMark("strong");
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode(u("strong", "Hello World!"), (b) => [
      b.strong("Hello World!"),
    ]);
  });

  describe("converts nested marks unist -> ProseMirror", () => {
    test("strong wrapping emphasis", () => {
      expect(fx).toConvertUnistNode(
        u("strong", u("emphasis", "Hello World!")),
        (b) => [b.strong(b.em("Hello World!"))],
      );
    });

    test("emphasis wrapping strong", () => {
      expect(fx).toConvertUnistNode(
        u("emphasis", u("strong", "Hello World!")),
        (b) => [b.em(b.strong("Hello World!"))],
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("plain", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.strong("Hello World!"),
        [u("strong", "Hello World!")],
      );
    });

    test("nested marks", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.strong(b.em("Hello World!")),
        [u("emphasis", u("strong", "Hello World!"))],
      );
    });
  });

  describe.each([["{Mod-b}"], ["{Mod-B}"]])("keymap %s", (key) => {
    test("no-op on empty selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        key,
        (b) => [b.p()],
        "",
      );
    });

    test("wraps the selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<from>cd<to>ef")],
        { anchor: "from", head: "to" },
        key,
        (b) => [b.p("ab<anchor>", b.strong("cd"), "<head>ef")],
        "ab**cd**ef",
      );
    });
  });

  describe("input rules", () => {
    test.each([
      ["**Test**", "**Test**", "Test"],
      ["**Hello World**", "**Hello World**", "Hello World"],
    ] as const)("matches %s", (input, md, contents) => {
      expect(fx).toTransformInlineInput(input, (b) => [b.strong(contents)], md);
    });

    test("matches ** across a paragraph break", () => {
      expect(fx).toTransformInlineInput(
        "**Test**{Enter}",
        (b) => [b.strong("Test")],
        "**Test**",
      );
    });

    test("matches __ across a paragraph break", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "__Test__{Enter}",
        (b) => [b.p(b.strong("Test")), b.p()],
        "**Test**",
      );
    });

    test.each([
      ["__Test__ ", "", " "],
      ["(__Test__)", "(", ")"],
      ["a __Test__, b", "a ", ", b"],
      ["€__Test__€", "€", "€"],
    ])(
      "matches __ next to whitespace or punctuation: %s",
      (input, before, after) => {
        expect(fx).toTransformInput(
          (b) => [b.p()],
          "start",
          input,
          (b) => [b.p(before, b.strong("Test"), after)],
          `${before}**Test**${after === " " ? "&#x20;" : after}`,
        );
      },
    );

    test("matches __ around a word containing it", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "__foo__bar__ ",
        (b) => [b.p(b.strong("foo__bar"), " ")],
        "**foo__bar**&#x20;",
      );
    });

    test.each([
      ["foo__bar__baz ", "foo__bar__baz&#x20;"],
      ["foo__bar__ ", "foo__bar\\_\\_&#x20;"],
      ["__foo__bar ", "\\_\\_foo__bar&#x20;"],
      ["1__2__3 ", "1__2__3&#x20;"],
      ["příliš__žluťoučký__kůň ", "příliš__žluťoučký__kůň&#x20;"],
    ])("does not match __ inside a word: %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test.each([
      ["**Test__", { intraword: "\\*\\*Test__", spaced: "\\*\\*Test\\_\\_" }],
    ] as const)("does not match %s", (input, md) => {
      expect(fx).toTransformInlineInput(input, () => [input], md);
    });

    test.each([
      ["**Test_* ", "Test_", " ", "\\**Test\\_*&#x20;"],
      ["**Test* * ", "Test", " * ", "\\**Test* \\*&#x20;"],
      ["**a\\** ", "a\\*", " ", "\\**a\\\\\\**&#x20;"],
    ])(
      "closes only italic with a single *: %s",
      (input, content, after, md) => {
        expect(fx).toTransformInput(
          (b) => [b.p()],
          "start",
          input,
          (b) => [b.p("*", b.em(content), `${after}<cursor>`)],
          md,
        );
      },
    );

    test.each([
      ["X*_Test**X", "X\\*\\_Test\\*\\*X"],
      ["X_*Test**X", "X\\_\\*Test\\*\\*X"],
      ["X* *Test**X", "X\\* \\*Test\\*\\*X"],
    ])("does not match mismatched *_ pairs: %s", (input, md) => {
      expect(fx).toTransformInlineInput(input, () => [input], md);
    });

    test.each([
      ["\\*\\*a\\*\\* ", "\\\\\\*\\\\\\*a\\\\\\*\\\\\\*&#x20;"],
      ["\\_\\_a\\_\\_ ", "\\\\\\_\\\\\\_a\\\\\\_\\\\\\_&#x20;"],
    ])("does not match escaped delimiters: %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test("matches after a backtick without inline code in the schema", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "` **a** ",
        (b) => [b.p("` ", b.strong("a"), " ")],
        "\\` **a**&#x20;",
      );
    });

    test.each([
      ["\\\\**a** ", "\\\\", "a", "\\\\\\\\**a**&#x20;"],
      ["**a\\\\** ", "", "a\\\\", "**a\\\\\\\\**&#x20;"],
      ["**a\\*** ", "", "a\\*", "**a\\\\\\***&#x20;"],
    ])("matches unescaped delimiters: %s", (input, before, content, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(before, b.strong(content), " ")],
        md,
      );
    });
  });

  describe("parses DOM", () => {
    test.each([
      ["<p><b>Hello</b></p>"],
      ["<p><strong>Hello</strong></p>"],
      ['<p><span style="font-weight: bold">Hello</span></p>'],
      ['<p><span style="font-weight: bolder">Hello</span></p>'],
      ['<p><span style="font-weight: 700">Hello</span></p>'],
      ['<p><b style="font-weight: 500">Hello</b></p>'],
      ['<p><b style="font-weight: inherit">Hello</b></p>'],
      ['<p><strong style="font-style: normal">Hello</strong></p>'],
    ])("bold: %s", (html) => {
      expect(fx).toParseDOM(html, (b) => [b.p(b.strong("Hello"))]);
    });

    test.each([
      ['<p><span style="font-weight: normal">Hello</span></p>'],
      ['<p><span style="font-weight: 400">Hello</span></p>'],
      ['<p><b style="font-weight: normal">Hello</b></p>'],
      ['<p><b style="font-weight: 400">Hello</b></p>'],
      ['<p><strong style="font-weight: normal">Hello</strong></p>'],
      ['<p><strong style="font-weight: 300">Hello</strong></p>'],
    ])("not bold: %s", (html) => {
      expect(fx).toParseDOM(html, (b) => [b.p("Hello")]);
    });

    test.each([
      ['<p><b>a<span style="font-weight: normal">b</span></b></p>'],
      ['<p><b>a<span style="font-weight: 400">b</span></b></p>'],
      ['<p><b>a<span style="font-weight: 300">b</span></b></p>'],
      ['<p><b>a<span style="font-weight: lighter">b</span></b></p>'],
      ['<p><b>a<strong style="font-weight: normal">b</strong></b></p>'],
    ])("not bold inside bold: %s", (html) => {
      expect(fx).toParseDOM(html, (b) => [b.p(b.strong("a"), "b")]);
    });

    test("text copied from Google Docs", () => {
      expect(fx).toParseDOM(
        '<b style="font-weight:normal;" id="docs-internal-guid-0"><p><span style="font-weight:400">plain </span><span style="font-weight:700">bold</span></p></b>',
        (b) => [b.p("plain ", b.strong("bold"))],
      );
    });
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p(b.strong("Hello"))],
      "<p><strong>Hello</strong></p>",
    );
  });
});
