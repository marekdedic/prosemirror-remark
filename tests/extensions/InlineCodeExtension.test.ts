import { describe, expect, test } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { BreakExtension } from "../../src/extensions/BreakExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { StrikethroughExtension } from "../../src/extensions/StrikethroughExtension";
import { ImageExtension } from "../../src/image/ImageExtension";
import { ExtendedAutolinkExtension } from "../../src/link/ExtendedAutolinkExtension";
import { LinkExtension } from "../../src/link/LinkExtension";
import { createExtensionFixture } from "../utils/fixture";
import { handleTextInput } from "../utils/input";

describe("InlineCodeExtension", () => {
  const fx = createExtensionFixture(new InlineCodeExtension(), [
    new BreakExtension(),
    new ImageExtension(),
  ]);

  const fxWithMarks = createExtensionFixture(new InlineCodeExtension(), [
    new BreakExtension(),
    new ItalicExtension(),
    new BoldExtension(),
    new StrikethroughExtension(),
  ]);

  const fxWithLinks = createExtensionFixture(new InlineCodeExtension(), [
    new BreakExtension(),
    new LinkExtension(),
    new ExtendedAutolinkExtension(),
  ]);

  test("handles the `inlineCode` unist node", () => {
    expect(fx).toHandleUnistNode("inlineCode");
  });

  test("provides the `code` ProseMirror mark", () => {
    expect(fx).toProvideMark("code");
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode(
      {
        type: "inlineCode",
        value: "Hello World!",
      },
      (b) => [b.code("Hello World!")],
    );
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.code("Hello World!"),
      [{ type: "inlineCode", value: "Hello World!" }],
    );
  });

  describe("keymap {Mod-`}", () => {
    test("no-op on empty selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "{Mod-`}",
        (b) => [b.p()],
        "",
      );
    });

    test("wraps the selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<from>cd<to>ef")],
        { anchor: "from", head: "to" },
        "{Mod-`}",
        (b) => [b.p("ab<anchor>", b.code("cd"), "<head>ef")],
        "ab`cd`ef",
      );
    });

    test("does not mark a hard break in the selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("a<from>b", b.br(), "c<to>d")],
        { anchor: "from", head: "to" },
        "{Mod-`}",
        (b) => [b.p("a<anchor>", b.code("b"), b.br(), b.code("c"), "<head>d")],
        "a`b`\\\n`c`d",
      );
    });

    test("does not mark an image in the selection", () => {
      expect(fx).toTransformInput(
        (b) => [
          b.p("a<from>b", b.img({ alt: "x", src: "https://i.test" }), "c<to>d"),
        ],
        { anchor: "from", head: "to" },
        "{Mod-`}",
        (b) => [
          b.p(
            "a<anchor>",
            b.code("b"),
            b.img({ alt: "x", src: "https://i.test" }),
            b.code("c"),
            "<head>d",
          ),
        ],
        "a`b`![x](https://i.test)`c`d",
      );
    });
  });

  describe("input rules", () => {
    test.each([
      ["```js", "\\`\\`\\`js"],
      ["````js", "\\`\\`\\`\\`js"],
    ])("does not match the code fence %j", (input, markdown) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        markdown,
      );
    });

    test("does not match the code fence ``` followed by Enter", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "```{Enter}",
        (b) => [b.p("```"), b.p("<cursor>")],
        "\\`\\`\\`",
      );
    });

    test("matches `Test`", () => {
      expect(fx).toTransformInlineInput(
        "`Test`",
        (b) => [b.code("Test")],
        "`Test`",
      );
    });

    test("matches `Hello World`", () => {
      expect(fx).toTransformInlineInput(
        "`Hello World`",
        (b) => [b.code("Hello World")],
        "`Hello World`",
      );
    });

    test.each([
      ["``a`", "\\`\\`a\\`"],
      ["`a``", "\\`a\\`\\`"],
    ])("does not match the unbalanced code span %j", (input, markdown) => {
      expect(fx).toTransformInlineInput(input, () => [input], markdown);
    });

    test.each([
      ["``a`b``", "a`b", "``a`b``"],
      ["```a``b```", "a``b", "`a``b`"],
      ["``a```b``", "a```b", "`a```b`"],
      ["`a``b`", "a``b", "`a``b`"],
      ["``Test``", "Test", "`Test`"],
    ])("matches the code span %j", (input, code, markdown) => {
      expect(fx).toTransformInlineInput(input, (b) => [b.code(code)], markdown);
    });

    test.each([
      ["`` ` ``", "`", "`` ` ``"],
      ["`` `a ``", "`a", "`` `a ``"],
      ["` a `", "a", "`a`"],
      ["`` a ``", "a", "`a`"],
    ])("matches the padded code span %j", (input, code, markdown) => {
      expect(fx).toTransformInlineInput(input, (b) => [b.code(code)], markdown);
    });

    test.each([
      ["``a```", "\\`\\`a\\`\\`\\`"],
      ["```a``", "\\`\\`\\`a\\`\\`"],
      ["` a`", "\\` a\\`"],
      ["`a `", "\\`a \\`"],
      ["``  a  ``", "\\`\\`  a  \\`\\`"],
      ["`` ``", "\\`\\` \\`\\`"],
    ])("does not match the code span %j", (input, markdown) => {
      expect(fx).toTransformInlineInput(input, () => [input], markdown);
    });

    test("matches ` across a paragraph break", () => {
      expect(fx).toTransformInlineInput(
        "`Test`{Enter}",
        (b) => [b.code("Test")],
        "`Test`",
      );
    });

    test.each([
      ["\\`a\\` ", "\\\\\\`a\\\\\\`&#x20;"],
      ["\\`a` ", "\\\\\\`a\\`&#x20;"],
      ["\\\\\\`a` ", "\\\\\\\\\\\\\\`a\\`&#x20;"],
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
      ["\\\\`a` ", "\\\\", "a", "\\\\\\\\`a`&#x20;"],
      ["`a\\` ", "", "a\\", "`a\\`&#x20;"],
      ["\\`a `b` ", "\\`a ", "b", "\\\\\\`a `b`&#x20;"],
    ])("matches unescaped delimiters: %s", (input, before, content, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(before, b.code(content), " ")],
        md,
      );
    });
  });

  describe("Markdown inside inline code", () => {
    test.each([
      ["*a* ", "`x*a* y`"],
      ["**a** ", "`x**a** y`"],
      ["~a~ ", "`x~a~ y`"],
      ["`a` ", "``x`a` y``"],
    ])("typing %j stays text", (input, markdown) => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p(b.code("x<cursor>y"))],
        "cursor",
        input,
        (b) => [b.p(b.code(`x${input}<cursor>y`))],
        markdown,
      );
    });

    test("a delimiter inside inline code with the other one outside stays text", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "`x*y` z* ",
        (b) => [b.p(b.code("x*y"), " z* <cursor>")],
        "`x*y` z\\*&#x20;",
      );
    });

    test("a closing delimiter inside inline code stays text", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("*a ", b.code("b*"), "<cursor>")],
        "cursor",
        " ",
        (b) => [b.p("*a ", b.code("b*"), " <cursor>")],
        "\\*a `b*`&#x20;",
      );
    });

    test("bold can still be typed around it", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "**`x`** ",
        (b) => [b.p(b.strong(b.code("x")), " <cursor>")],
        "**`x`**&#x20;",
      );
    });

    test("italic can still be typed around it", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "*a `b` c* ",
        (b) => [b.p(b.em("a ", b.code("b"), " c"), " <cursor>")],
        "*a `b` c*&#x20;",
      );
    });

    test.each([
      ["*`a*`* ", "em", "a*", "*`a*`*&#x20;"],
      ["*`*`* ", "em", "*", "*`*`*&#x20;"],
      ["_`a_`_ ", "em", "a_", "*`a_`*&#x20;"],
      ["**`a*`** ", "strong", "a*", "**`a*`**&#x20;"],
      ["__`a_`__ ", "strong", "a_", "**`a_`**&#x20;"],
      ["~`a~`~ ", "strikethrough", "a~", "~~`a~`~~&#x20;"],
      ["~~`a~`~~ ", "strikethrough", "a~", "~~`a~`~~&#x20;"],
    ] as const)(
      "delimiters in inline code are not part of those around it: %s",
      (input, mark, content, markdown) => {
        expect(fxWithMarks).toTransformInput(
          (b) => [b.p("<cursor>")],
          "cursor",
          input,
          (b) => [b.p(b[mark](b.code(content)), " <cursor>")],
          markdown,
        );
      },
    );

    test("a backslash in inline code does not escape a backtick after it", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p(b.code("a\\"), "`b`<cursor>")],
        "cursor",
        " ",
        (b) => [b.p(b.code("a\\b"), " <cursor>")],
        "`a\\b`&#x20;",
      );
    });

    test.each(["foo *a* ", "foo **a** ", "foo ~a~ ", "foo `a` "])(
      "%j typed at once stays text",
      (input) => {
        const editor = renderProseMirror(fxWithMarks.b.doc(fxWithMarks.b.p()), {
          editorProps: { plugins: fxWithMarks.pmu.plugins() },
        });

        expect(
          handleTextInput(
            editor,
            fxWithMarks.pmu.inputRulesPlugin(),
            1,
            1,
            input,
          ),
        ).toBe(false);
      },
    );

    test("a backslash in inline code does not escape a delimiter after it", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "**`C:\\`** ",
        (b) => [b.p(b.strong(b.code("C:\\")), " <cursor>")],
        "**`C:\\`**&#x20;",
      );
    });

    test.each([
      ["`__init__` ", "__init__", "`__init__`&#x20;"],
      ["`_init_` ", "_init_", "`_init_`&#x20;"],
      ["`**kwargs**` ", "**kwargs**", "`**kwargs**`&#x20;"],
      ["`*args*` ", "*args*", "`*args*`&#x20;"],
      ["`a *b* c` ", "a *b* c", "`a *b* c`&#x20;"],
      ["`~x~` ", "~x~", "`~x~`&#x20;"],
      ["``a ` *b* c`` ", "a ` *b* c", "``a ` *b* c``&#x20;"],
      ["`*a*\\` ", "*a*\\", "`*a*\\`&#x20;"],
    ])("delimiters stay text while typing %s", (input, content, markdown) => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        input,
        (b) => [b.p(b.code(content), " <cursor>")],
        markdown,
      );
    });

    test.each([
      ["`[[a](b)` ", "[a](b)", "`[a](b)`&#x20;"],
      ["`x [[a](b) y` ", "x [a](b) y", "`x [a](b) y`&#x20;"],
      ["`<http://a.test>` ", "<http://a.test>", "`<http://a.test>`&#x20;"],
      ["`www.a.test b` ", "www.a.test b", "`www.a.test b`&#x20;"],
      ["`me@a.test b` ", "me@a.test b", "`me@a.test b`&#x20;"],
    ])("links stay text while typing %s", (input, content, markdown) => {
      expect(fxWithLinks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        input,
        (b) => [b.p(b.code(content), " <cursor>")],
        markdown,
      );
    });

    test("a link ending in inline code being typed stays text", () => {
      expect(fxWithLinks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "[[a `b](c) d` ",
        (b) => [b.p("[a ", b.code("b](c) d"), " <cursor>")],
        "\\[a `b](c) d`&#x20;",
      );
    });

    test("an unclosed backtick does not affect a link on the next line", () => {
      expect(fxWithLinks).toTransformInput(
        (b) => [b.p("a ` b", b.br(), "<cursor>")],
        "cursor",
        "[[c](d) ",
        (b) => [
          b.p(
            "a ` b",
            b.br(),
            b.link({ href: "d", title: null }, "c"),
            " <cursor>",
          ),
        ],
        "a \\` b\\\n[c](d)&#x20;",
      );
    });

    test("a closing delimiter in inline code being typed stays text", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "*a `b* c` ",
        (b) => [b.p("*a ", b.code("b* c"), " <cursor>")],
        "\\*a `b* c`&#x20;",
      );
    });

    test("an unclosed backtick does not affect the next line", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("a ` b", b.br(), "<cursor>")],
        "cursor",
        "*c* ",
        (b) => [b.p("a ` b", b.br(), b.em("c"), " <cursor>")],
        "a \\` b\\\n*c*&#x20;",
      );
    });

    test("an escaped backtick does not start inline code", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        "\\`a *b* ",
        (b) => [b.p("\\`a ", b.em("b"), " <cursor>")],
        "\\\\\\`a *b*&#x20;",
      );
    });

    test("a backtick in inline code does not start inline code", () => {
      expect(fxWithMarks).toTransformInput(
        (b) => [b.p(b.code("a`"), " <cursor>")],
        "cursor",
        "*b* ",
        (b) => [b.p(b.code("a`"), " ", b.em("b"), " <cursor>")],
        "`` a` `` *b*&#x20;",
      );
    });

    test.each([
      ["*a*", "`x*a*y`"],
      ["**a** b", "`x**a** by`"],
    ])("pasting %j stays text", (text, markdown) => {
      expect(fxWithMarks).toTransformPaste(
        (b) => [b.p(b.code("x<cursor>y"))],
        "cursor",
        text,
        (b) => [b.p(b.code(`x${text}<cursor>y`))],
        markdown,
      );
    });
  });

  test("parses DOM", () => {
    expect(fx).toParseDOM("<p><code>Hello</code></p>", (b) => [
      b.p(b.code("Hello")),
    ]);
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p(b.code("Hello"))],
      "<p><code>Hello</code></p>",
    );
  });
});
